/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: __dirname,
  turbopack: { root: __dirname },
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
  // The test version of the staff area needs these files at run time.
  outputFileTracingIncludes: {
    "/staff": ["./db/schema.sql", "./node_modules/@electric-sql/pglite/dist/**/*"],
    "/staff/**/*": ["./db/schema.sql", "./node_modules/@electric-sql/pglite/dist/**/*"],
  },
};

module.exports = nextConfig;
