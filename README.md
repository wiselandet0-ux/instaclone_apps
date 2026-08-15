# InstaClone / Rozla local setup

1. Open two terminals in this folder.
2. In the first, run `node server.js`. The API starts at `http://localhost:5000` and creates `data/db.json` with demo posts and stories.
3. In the second, run `node frontend-server.js`. The frontend starts at `http://localhost:3000`.
4. Open `http://localhost:3000`. Use `wisiestar` / `rozla123` to log in, or `admin` / `admin123` for the admin account.

If the API is unavailable, the feed and stories show built-in mock content instead of staying on the loading message. Start the API again to save new posts and stories to `data/db.json`.

## Video uploads

Select a video in the Upload page and publish it. The frontend sends it as a data URL to `POST /api/posts/upload`; the backend saves it under `assets/uploads/` and records `videoUrl`, `thumbnailUrl`, and `caption` on the post. In production, replace `saveUpload` with Cloudinary or S3 storage.
