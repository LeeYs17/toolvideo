const apiUrl = new URL(process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://127.0.0.1:8000');

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  images: {
    remotePatterns: [{
      protocol: apiUrl.protocol.replace(':', ''),
      hostname: apiUrl.hostname,
      port: apiUrl.port,
    }],
  },
};

export default nextConfig;
