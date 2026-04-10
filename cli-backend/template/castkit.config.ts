export default {
  appId: "example-app",
  backendUrl: process.env.NEXT_PUBLIC_BACKEND_URL || "http://localhost:5000",
  permissions: ["post.write", "profile.read"]
};
