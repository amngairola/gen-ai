# Database Schema & Migration Guide

Pragya AI uses **Supabase PostgreSQL** for conversation persistence and chronological/keyword memory retrieval.

## Schema Overview

### `conversations`
| Column | Type | Notes |
|---|---|---|
| `id` | `UUID` (PK) | Conversation identifier |
| `title` | `TEXT` | First 80 characters of initial user query |
| `user_id` | `TEXT` (nullable) | Owner UUID (`auth.uid()::text`); `NULL` for pre-migration legacy rows |
| `created_at` | `TIMESTAMPTZ` | Creation timestamp (UTC) |
| `updated_at` | `TIMESTAMPTZ` | Last activity timestamp (UTC) |

### `messages`
| Column | Type | Notes |
|---|---|---|
| `id` | `UUID` (PK) | Message identifier |
| `conversation_id` | `UUID` (FK) | References `conversations(id)` |
| `user_id` | `TEXT` (nullable) | Owner UUID (`auth.uid()::text`) |
| `role` | `TEXT` | `"user"` or `"assistant"` |
| `content` | `TEXT` | Message text |
| `metadata` | `JSONB` | Stores `sources`, `intent`, `dateResolved`, `studyContext`, and `vector_indexed` status |
| `created_at` | `TIMESTAMPTZ` | Creation timestamp (UTC) |

---

## Migration: `001_upgrade_pragya_schema.sql`

File: [server/database/migrations/001_upgrade_pragya_schema.sql](../server/database/migrations/001_upgrade_pragya_schema.sql)

The migration is **idempotent and non-destructive**:
1. Adds nullable `user_id` (`TEXT`) to `conversations` and `messages`, and `metadata` (`JSONB DEFAULT '{}'::jsonb`) to `messages`, **without assigning legacy rows to an arbitrary user**.
2. Creates B-tree indexes on `user_id`, `created_at DESC`, `updated_at DESC`, `conversation_id`, and `role`.
3. Creates a GIN Full-Text Search index (`idx_messages_content_fts`) on `to_tsvector('english', content)`.
4. Enables Row Level Security (RLS) on both tables:
   - **`conversations` policy:** `auth.uid() IS NOT NULL AND user_id = auth.uid()::text`
   - **`messages` policy (parent-inherited):** `auth.uid() IS NOT NULL AND EXISTS (SELECT 1 FROM conversations c WHERE c.id = messages.conversation_id AND c.user_id = auth.uid()::text)`
5. Conditionally creates `conversation_memory` (`vector(768)`) if `pgvector` is installed (active memory currently uses Pinecone).

## Service-Role & Runtime Behavior
Because the Express server connects with `SUPABASE_SERVICE_ROLE_KEY` (which bypasses RLS), [server/database/supabaseService.js](../server/database/supabaseService.js) strictly enforces `user_id` ownership filters on every query, returns `403` on cross-user `conversationId` collisions, and merges JSONB fields in `updateMessageMetadata` so vector indexing status never overwrites `sources` or `studyContext`.
