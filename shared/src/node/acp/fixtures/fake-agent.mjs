// A tiny ACP agent for the backend test: answers one prompt with a fenced block, then waits for the next.
import { createInterface } from "node:readline";

function send(message) {
  process.stdout.write(
    `${JSON.stringify({
     jsonrpc: "2.0",
     ...message 
  })}\n`
  );
}

createInterface({ input: process.stdin }).on("line", line => {
  const message = JSON.parse(line);
  switch (message.method) {
    case "initialize":
      send({
         id: message.id,
         result: {
         protocolVersion: 1,
         agentCapabilities: {
         loadSession: false 
      } 
      } 
      });
      break;
    case "session/new":
      send({
         id: message.id,
         result: {
         sessionId: "fake-session" 
      } 
      });
      break;
    case "session/prompt":
      send({
        method: "session/update",
        params: {
           sessionId: "fake-session",
           update: {
           sessionUpdate: "agent_message_chunk",
           content: {
           type: "text",
           text: "from fake agent" 
        } 
        } 
        }
      });
      send({
         id: message.id,
         result: {
         stopReason: "end_turn" 
      } 
      });
      break;
    default:
      break;
  }
});
