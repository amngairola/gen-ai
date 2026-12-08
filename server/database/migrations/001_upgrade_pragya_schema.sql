-- ==============================================================================
-- Migration: 001_upgrade_pragya_schema.sql
-- Description: Incremental migration for Pragya AI conversation memory & security
-- Safe and non-destructive: Preserves all existing conversations and messages
-- without assigning legacy rows to an arbitrary user.
-- ==============================================================================

-- 1. Add user_id (nullable TEXT matching auth.uid()::text) to conversations
ALTER TABLE IF EXISTS conversations
ADD COLUMN IF NOT EXISTS user_id TEXT;

ALTER TABLE IF EXISTS conversations
ALTER COLUMN user_id DROP DEFAULT;

-- 2. Add user_id and metadata to messages
ALTER TABLE IF EXISTS messages
ADD COLUMN IF NOT EXISTS user_id TEXT;

ALTER TABLE IF EXISTS messages
ALTER COLUMN user_id DROP DEFAULT;

ALTER TABLE IF EXISTS messages
ADD COLUMN IF NOT EXISTS metadata JSONB DEFAULT '{}'::jsonb;

-- 3. Create performance indexes for user isolation, date filtering, and conversation lookup
CREATE INDEX IF NOT EXISTS idx_conversations_user_id ON conversations(user_id);
CREATE INDEX IF NOT EXISTS idx_conversations_created_at ON conversations(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_conversations_updated_at ON conversations(updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_id ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_messages_user_id ON messages(user_id);
CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_role ON messages(role);

-- 4. Full text search index on message content for keyword retrieval
CREATE INDEX IF NOT EXISTS idx_messages_content_fts ON messages USING gin(to_tsvector('english', content));

-- 5. Row Level Security (RLS) policies for strict tenant isolation
-- Legacy rows with user_id IS NULL are preserved safely and inaccessible to clients.
-- Messages inherit access restrictions through their parent conversation.
ALTER TABLE IF EXISTS conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can manage own conversations" ON conversations;
CREATE POLICY "Users can manage own conversations"
  ON conversations
  FOR ALL
  USING (auth.uid() IS NOT NULL AND user_id = auth.uid()::text)
  WITH CHECK (auth.uid() IS NOT NULL AND user_id = auth.uid()::text);

DROP POLICY IF EXISTS "Users can manage own messages" ON messages;
DROP POLICY IF EXISTS "Users can manage messages of own conversations" ON messages;
CREATE POLICY "Users can manage messages of own conversations"
  ON messages
  FOR ALL
  USING (
    auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1 FROM conversations c
      WHERE c.id = messages.conversation_id
        AND c.user_id = auth.uid()::text
    )
  )
  WITH CHECK (
    auth.uid() IS NOT NULL
    AND (user_id IS NULL OR user_id = auth.uid()::text)
    AND EXISTS (
      SELECT 1 FROM conversations c
      WHERE c.id = messages.conversation_id
        AND c.user_id = auth.uid()::text
    )
  );

-- 6. Optional: Conversation memory vector embeddings table if pgvector is enabled
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_extension WHERE extname = 'vector'
    ) THEN
        CREATE TABLE IF NOT EXISTS conversation_memory (
            id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            user_id TEXT,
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
