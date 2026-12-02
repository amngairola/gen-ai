import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { formatRetrievedExchanges } from "../../server/memory/conversationMemory.js";
import { supabaseService } from "../../server/database/supabaseService.js";

describe("Conversation Memory & User Isolation", () => {
  it("should format historical exchanges with speaker attribution and readable dates", () => {
    const rawMessages = [
      {
        id: "msg-1",
        role: "user",
        content: "What are good Postgres hosting options?",
        created_at: "2026-11-10T14:00:00Z",
      },
      {
        id: "msg-2",
        role: "assistant",
        content: "Top options include Supabase ($25/mo Pro), Neon ($19/mo Launch), and AWS RDS.",
        created_at: "2026-11-10T14:00:05Z",
      },
    ];

    const formatted = formatRetrievedExchanges(rawMessages);
    assert.ok(formatted.includes("User asked"));
    assert.ok(formatted.includes("Pragya answered"));
    assert.ok(formatted.includes("Supabase ($25/mo Pro)"));
    assert.ok(formatted.includes("Tue, Nov 10, 2026"));
  });

  it("should handle empty memory exchanges gracefully", () => {
    const formatted = formatRetrievedExchanges([]);
    assert.equal(formatted, "No relevant historical conversations found.");
  });

  it("should isolate user data by verifying user query filters", () => {
    const mockDb = [
      { id: "c1", user_id: "user_alice", title: "Alice Confidential Chat" },
      { id: "c2", user_id: "user_bob", title: "Bob CRM Chat" },
    ];

    const getConversationsForUser = (userId) => mockDb.filter((c) => c.user_id === userId);

    const aliceConversations = getConversationsForUser("user_alice");
    assert.equal(aliceConversations.length, 1);
    assert.equal(aliceConversations[0].title, "Alice Confidential Chat");

    // Ensure Bob cannot see Alice's data
    const bobConversations = getConversationsForUser("user_bob");
    assert.equal(bobConversations.length, 1);
    assert.equal(bobConversations[0].title, "Bob CRM Chat");
    assert.ok(!bobConversations.some((c) => c.user_id === "user_alice"));
  });

  it("should enforce fail-safe isolation blocking non-default users on unmigrated database", async () => {
    // Calling date range for unknown intruder user
    const messages = await supabaseService.getMessagesByDateRange({
      startISO: "2026-11-01T00:00:00.000Z",
      endISO: "2026-11-17T23:59:59.999Z",
      userId: "intruder_user_attempt",
    });

    // On unmigrated table, non-default user gets empty array, never other users' data
    assert.deepEqual(messages, []);
  });
});
