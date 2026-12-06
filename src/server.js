const { createApp } = require("./app");

// Cloud Run sets PORT (8080 by default); use the same default locally.
const port = Number(process.env.PORT) || 8080;

const server = createApp().listen(port, () => {
  console.log(`my-moments-backend listening on port ${port}`);
});

// Cloud Run sends SIGTERM before stopping an instance; finish in-flight
// requests, then exit.
const shutdown = (signal) => {
  console.log(`${signal} received, shutting down`);
  server.close(() => process.exit(0));
};

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
