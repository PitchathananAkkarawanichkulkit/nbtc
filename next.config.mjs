/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingIncludes: {
    '/api/export': ['./templates/**/*'],
  },
};

export default nextConfig;
