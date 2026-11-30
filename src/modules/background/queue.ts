type JobKind = "drain" | "maintenance";
type Task = () => Promise<void>;

export function createBackgroundQueue(
  topic: string,
  tasks: { drain: Task; maintenance?: Task },
  send: (topic: string, payload: { kind: JobKind }) => Promise<unknown>,
) {
  async function enqueueBackgroundJob(kind: JobKind = "drain") {
    await send(topic, { kind });
  }

  async function processBackgroundJob(message: unknown) {
    const kind =
      message && typeof message === "object" && "kind" in message
        ? message.kind
        : undefined;
    const task =
      kind === "drain" || kind === "maintenance" ? tasks[kind] : undefined;
    if (!task) throw new Error("Invalid background job");
    await task();
  }

  async function handleQueueDelivery(
    message: unknown,
    metadata: { topicName: string },
  ) {
    if (metadata.topicName !== topic) throw new Error("Unexpected queue topic");
    await processBackgroundJob(message);
  }

  return { enqueueBackgroundJob, processBackgroundJob, handleQueueDelivery };
}
