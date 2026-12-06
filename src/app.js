const express = require("express");

const { version } = require("../package.json");

// Builds the Express app without starting a server, so tests can drive it
// directly with supertest.
const createApp = () => {
  const app = express();

  app.disable("x-powered-by");
  app.use(express.json({ limit: "100kb" }));

  app.get("/", (req, res) => {
    res.json({ name: "my-moments-backend", version });
  });

  // Liveness check for Cloud Run and local smoke tests. Not "/healthz":
  // Cloud Run reserves some paths ending in "z".
  app.get("/health", (req, res) => {
    res.json({ status: "ok" });
  });

  app.use((req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  // Express recognises error handlers by their four arguments, so `next`
  // must stay even though it is unused.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    // Raised by express.json() for malformed or oversized bodies.
    if (err.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Invalid JSON body" });
    }
    if (err.type === "entity.too.large") {
      return res.status(413).json({ error: "Request body too large" });
    }

    console.error(err);
    res.status(500).json({ error: "Internal server error" });
  });

  return app;
};

module.exports = { createApp };
