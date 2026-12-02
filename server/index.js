import app from "./app.js";

const PORT = process.env.PORT || 2000;

app.listen(PORT, () => {
  console.log(`Pragya AI Backend listening on port ${PORT}`);
  console.log(`Ready for requests. Health check at http://localhost:${PORT}/api/health`);
});
