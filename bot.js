import { createServer } from "http";
const PORT = process.env.PORT || 3000;
createServer((req, res) => { res.writeHead(200); res.end("Bot en ligne ✅"); })
  .listen(PORT, () => console.log(`🌐 HTTP actif sur port ${PORT}`));
