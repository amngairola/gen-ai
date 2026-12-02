-- ==============================================================================
-- Migration: 001_upgrade_pragya_schema.sql
-- Description: Incremental migration for Pragya AI conversation memory & security
-- Safe and non-destructive: Preserves all existing conversations and messages.
-- ==============================================================================

-- 1. Add user_id to conversations for multi-tenant user isolation
ALTER TABLE IF EXISTS conversations
ADD COLUMN IF NOT EXISTS user_id TEXT DEFAULT 'default_user';

-- 2. Add user_id and metadata to messages
ALTER TABLE IF EXISTS messages
ADD COLUMN IF NOT EXISTS user_id TEXT DEFAULT 'default_user';

ALTER TABLE IF EXISTS messages
ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

-- 3. Backfill any existing NULL user_id records to preserve legacy data
UPDATE conversations
SET user_id = 'default_user'
WHERE user_id IS NULL;

UPDATE messages
SET user_id = 'default_user'
WHERE user_id IS NULL;

-- 4. Create performance indexes for user isolation, date filtering, and conversation lookup
CREATE INDEX IF NOT EXISTS idx_conversations_user_id ON conversations(user_id);
CREATE INDEX IF NOT EXISTS idx_conversations_created_at ON conversations(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_updated_at ON conversations(updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_messages_user_id ON messages(user_id);
CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_role ON messages(role);

-- 5. Full text search index on message content for keyword retrieval
CREATE INDEX IF NOT EXISTS idx_messages_content_fts ON messages USING gin(to_tsvector('english', content));

-- 6. Optional: Conversation memory vector embeddings table if pgvector is enabled
-- (Can run alongside or as an alternative to external Pinecone memory indexing)
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_extension WHERE extname = 'vector'
    ) THEN
        CREATE TABLE IF NOT EXISTS conversation_memory (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id TEXT NOT NULL DEFAULT 'default_user',
            conversation_id UUID REFERENCES conversations(id) ON DELETE CASCADE,
            message_id UUID REFERENCES messages(id) ON DELETE CASCADE,
            role TEXT NOT NULL,
            content TEXT NOT NULL,
            embedding vector(768),
            created_at TIMESTAMPTZ DEFAULT now(),
            metadata JSONB DEFAULT '{}'::jsonb
        );

        CREATE INDEX IF NOT EXISTS idx_conv_memory_user_id ON conversation_memory(user_id);
        CREATE INDEX IF NOT EXISTS idx_conv_memory_created_at ON conversation_memory(created_at DESC);
    END IF;
END $$;
