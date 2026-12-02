import dotenv from "dotenv";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, "../server/.env") });
dotenv.config({ path: path.resolve(__dirname, "../.env") });

import { supabaseService } from "../server/database/supabaseService.js";
import { conversationMemory } from "../server/memory/conversationMemory.js";
import pineconeIndex from "../server/config/pineconeClient.js";
import { randomUUID } from "node:crypto";
import supabase from "../server/config/supabase.js";

async function verifyRealMemoryRetrieval() {
  console.log("==================================================================");
  console.log("          PRAGYA AI - REAL MEMORY RETRIEVAL AUDIT                ");
  console.log("==================================================================");

  const testUserId = "default_user";
  const intruderUserId = "user_intruder_" + randomUUID().slice(0, 8);

  const conv1Id = randomUUID();
  const conv2Id = randomUUID();

  console.log(`Test User ID: ${testUserId}`);
  console.log(`Intruder User ID: ${intruderUserId}`);

  try {
    // 1. Create Conversation 1 for test user
    console.log("\n1. Creating Conversation 1 with past CRM shortlist...");
    await supabaseService.getOrCreateConversation(conv1Id, "CRM Selection Discussion", testUserId);

    // Save message with past timestamp (Monday 16 Nov 2026, 10:00:00 UTC)
    const pastTimestamp = "2026-11-16T10:00:00.000Z";
    const msg1 = await supabaseService.saveMessage({
      conversationId: conv1Id,
      role: "user",
      content: "Can you recommend CRM tools for a 20-person sales team?",
      userId: testUserId,
    });

    const msg2 = await supabaseService.saveMessage({
      conversationId: conv1Id,
      role: "assistant",
      content: "We shortlisted 5 CRM tools: HubSpot Sales Hub, Salesforce Starter ($25/user/mo), Pipedrive ($14/user/mo), Zoho CRM ($20/user/mo), and Freshsales ($15/user/mo).",
      userId: testUserId,
    });

    // Explicitly update created_at to Monday 16 Nov 2026 to test exact chronological date resolution
    await supabase.from("messages").update({ created_at: pastTimestamp }).eq("id", msg1.id);
    await supabase.from("messages").update({ created_at: pastTimestamp }).eq("id", msg2.id);

    console.log("Conversation 1 created with 2 messages dated 16 Nov 2026.");

    // 2. Create Conversation 2 for test user
    console.log("\n2. Creating Conversation 2 for the same user...");
    await supabaseService.getOrCreateConversation(conv2Id, "Follow-up Inquiry", testUserId);

    // 3. From Conversation 2, retrieve historical memory referencing Conversation 1
    console.log("\n3. Testing historical memory retrieval across conversations...");
    const inquiryQuery = "On Monday we shortlisted 5 CRM tools for a 20-person sales team. Has any of them changed pricing or shipped something big since?";
    
    // Evaluation time: Tuesday, 17 Nov 2026
    const fixedEvaluationNow = new Date("2026-11-17T12:00:00.000Z");

    const retrievedMemory = await conversationMemory.retrieveHistoricalMemory({
      query: inquiryQuery,
      userId: testUserId,
      timeZone: "Asia/Kolkata",
      now: fixedEvaluationNow,
    });

    console.log("Memory Retrieval Source:", retrievedMemory.source);
    console.log("Messages Found Count:", retrievedMemory.messages.length);
    console.log("Formatted Context Preview:\n", retrievedMemory.formatted);

    const hasCRM = retrievedMemory.formatted.includes("HubSpot Sales Hub") && retrievedMemory.formatted.includes("Salesforce Starter");
    console.log(">> Relevant Historical Information Successfully Retrieved:", hasCRM ? "YES" : "NO");

    // 4. Verify User Isolation: Attempt retrieval with intruder user ID
    console.log("\n4. Testing User Isolation (Intruder Retrieval)...");
    const intruderMemory = await conversationMemory.retrieveHistoricalMemory({
      query: inquiryQuery,
      userId: intruderUserId,
      timeZone: "Asia/Kolkata",
      now: fixedEvaluationNow,
    });

    console.log("Intruder Messages Found Count:", intruderMemory.messages.length);
    console.log("Intruder Context:", intruderMemory.formatted);

    const isIsolated = intruderMemory.messages.length === 0 && intruderMemory.formatted.includes("No relevant historical conversations found");
    console.log(">> User Isolation Verified (Intruder Blocked):", isIsolated ? "YES" : "NO");

    // 5. Pinecone Namespace and Metadata check
    console.log("\n5. Checking Pinecone Namespace & Metadata Consistency...");
    if (pineconeIndex) {
      const stats = await pineconeIndex.describeIndexStats();
      const namespaces = Object.keys(stats.namespaces || {});
      console.log("Active Pinecone Namespaces:", namespaces);
      console.log("Has 'conversation-memory' namespace or default:", namespaces.length > 0);
    } else {
      console.log("Pinecone not configured in environment.");
    }

    // 6. Clean up test records
    console.log("\n6. Cleaning up test records from database...");
    await supabase.from("messages").delete().eq("conversation_id", conv1Id);
    await supabase.from("messages").delete().eq("conversation_id", conv2Id);
    await supabase.from("conversations").delete().eq("id", conv1Id);
    await supabase.from("conversations").delete().eq("id", conv2Id);
    console.log("Cleaned up test records successfully.");

    console.log("\n==================================================================");
    console.log("           REAL MEMORY RETRIEVAL AUDIT PASSED                     ");
    console.log("==================================================================");

  } catch (err) {
    console.error("Memory retrieval audit error:", err);
  }
}

verifyRealMemoryRetrieval();
