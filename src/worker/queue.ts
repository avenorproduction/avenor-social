import { Queue } from "bullmq";
import { createRedisConnection } from "./redis";

export const WORKFLOWS_QUEUE = "workflows";

export function createWorkflowsQueue() {
  return new Queue(WORKFLOWS_QUEUE, { connection: createRedisConnection() });
}
