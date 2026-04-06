import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();

async function startServer() {
  const PORT = 3000;

  // API Routes
  app.get("/api/health", (req, res) => {
    res.json({ 
      status: "ok", 
      engine: "Pulse Pro Signal Engine (Express Backend)",
      timestamp: new Date().toISOString()
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production" && !process.env.VERCEL) {
    console.log("Starting in DEVELOPMENT mode");
    const vite = await createViteServer({
      server: { 
        middlewareMode: true,
        host: '0.0.0.0'
      },
      appType: "custom",
    });
    app.use(vite.middlewares);

    // Fallback for SPA in development
    app.get('*', async (req, res, next) => {
      const url = req.originalUrl;
      const pathname = req.path;
      
      console.log(`Request: ${url} (path: ${pathname})`);

      // Skip if it looks like a static asset or a source file that Vite should have handled
      // We check the pathname to avoid being confused by query parameters
      if (pathname.includes('.') && !pathname.endsWith('.html')) {
        console.log(`  Skipping fallback for asset: ${pathname}`);
        return next();
      }

      try {
        console.log(`  Serving index.html for: ${url}`);
        const indexPath = path.resolve(__dirname, 'index.html');
        if (!fs.existsSync(indexPath)) {
          console.error(`  index.html not found at ${indexPath}`);
          return res.status(404).send("index.html not found");
        }
        let template = fs.readFileSync(indexPath, 'utf-8');
        template = await vite.transformIndexHtml(url, template);
        res.status(200).set({ 'Content-Type': 'text/html' }).end(template);
      } catch (e) {
        console.error("  Vite transformation error:", e);
        if (e instanceof Error) {
          vite.ssrFixStacktrace(e);
        }
        next(e);
      }
    });
  } else {
    console.log("Starting in PRODUCTION mode");
    // Production static serving
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Only listen if not on Vercel
  if (!process.env.VERCEL) {
    app.listen(PORT, "0.0.0.0", () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  }
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
});

export default app;
