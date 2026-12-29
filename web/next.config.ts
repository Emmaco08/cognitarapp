import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  serverExternalPackages: ["sql.js"],
  async redirects() {
    const portal = [{ type: "host" as const, value: "portal\\..*" }];
    // Keep invite links and in-progress exam URLs intact. Use the same screens
    // as the app when a saved dashboard link has an exact mobile equivalent.
    const screens: Record<string, string> = {
      "/teacher/add-student": "/teacher/add-person",
      "/teacher/common-entrance": "/teacher/entrance",
      "/teacher/create-exam": "/teacher/create",
      "/teacher/import-exam": "/teacher/import",
      "/teacher/jamb-cbt": "/teacher/jamb",
      "/teacher/analytics": "/teacher/analytics",
      "/teacher/progression": "/teacher/progression",
      "/teacher/exams-management": "/teacher/papers",
      "/teacher/exam/:examId/questions": "/teacher/bank?examId=:examId",
      "/teacher/exam/:examId/groups": "/teacher/organise?examId=:examId",
      "/teacher/exam/:examId/settings": "/teacher/paper?examId=:examId",
      "/teacher/support": "/teacher/live",
      "/admin/add-admin": "/admin/member-form?role=admin",
      "/admin/add-teacher": "/admin/member-form?role=teacher",
      "/admin/add-student": "/admin/member-form?role=student",
      "/admin/edit-teacher/:id": "/admin/member-form?role=teacher&mode=edit&id=:id",
      "/admin/edit-student/:id": "/admin/member-form?role=student&mode=edit&id=:id",
      "/admin/student/:id": "/admin/member?role=student&id=:id",
      "/admin/support": "/admin/live",
      "/admin/cloud": "/admin/cloud",
      "/admin/common-entrance": "/admin/entrance",
      "/admin/school-settings": "/admin/settings",
      "/admin/pending-students": "/admin/pending-list",
      "/admin/exams-management": "/admin/papers",
      "/admin/students": "/admin/people",
      "/admin/teachers": "/admin/people",
      "/admin/school-analytics": "/admin/analytics",
      "/admin/usage-insights": "/admin/usage",
      "/admin/audit-logs": "/admin/logs",
      "/admin/warning-logs": "/admin/warnings",
      "/admin/results": "/admin/reports",
      "/admin/exam-attempts": "/admin/reports",
      "/student/exam/:examId/start": "/student/brief?examId=:examId",
      "/result/:attemptId": "/student/score?attemptId=:attemptId",
    };
    return [
      ...Object.entries(screens).map(([source, path]) => ({
        source, has: portal, destination: "/campus" + path, permanent: false,
      })),
      ...["/", "/student", "/teacher", "/admin"].map(source => ({
        source, has: portal, destination: "/campus", permanent: false,
      })),
      { source: "/s/:code", has: portal, destination: "/campus?school=:code", permanent: false },
      {
        source: "/portal",
        has: [{ type: "host", value: "portal\\..*" }],
        destination: "/",
        permanent: true,
      },
      {
        source: "/portal/:path*",
        has: [{ type: "host", value: "portal\\..*" }],
        destination: "/:path*",
        permanent: true,
      },
      {
        source: "/dashboard",
        has: [{ type: "host", value: "portal\\..*" }],
        destination: "/admin",
        permanent: true,
      },
      {
        source: "/dashboard",
        missing: [{ type: "host", value: "portal\\..*" }],
        destination: "https://portal.cognitara.net/admin",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return {
      beforeFiles: [
        { source: "/campus", destination: "/campus/index.html" },
        // Host-isolated Online Exam Portal exclusively on portal.cognitara.net
        // Zero Edge Middleware invocations on Free Vercel Hobby!
        {
          source: "/s/:code",
          has: [{ type: "host", value: "portal\\..*" }],
          destination: "/p-host?school=:code",
        },
        {
          source: "/",
          has: [{ type: "host", value: "portal\\..*" }],
          destination: "/p-host",
        },
        {
          source: "/register",
          has: [{ type: "host", value: "portal\\..*" }],
          destination: "/p-host/register",
        },
        {
          source: "/student",
          has: [{ type: "host", value: "portal\\..*" }],
          destination: "/p-host/student",
        },
        {
          source: "/student/:path*",
          has: [{ type: "host", value: "portal\\..*" }],
          destination: "/p-host/student/:path*",
        },
        {
          source: "/teacher",
          has: [{ type: "host", value: "portal\\..*" }],
          destination: "/p-host/teacher",
        },
        {
          source: "/teacher/:path*",
          has: [{ type: "host", value: "portal\\..*" }],
          destination: "/p-host/teacher/:path*",
        },
        {
          source: "/admin",
          has: [{ type: "host", value: "portal\\..*" }],
          destination: "/p-host/admin",
        },
        {
          source: "/admin/:path*",
          has: [{ type: "host", value: "portal\\..*" }],
          destination: "/p-host/admin/:path*",
        },
        {
          source: "/exam/:examId",
          has: [{ type: "host", value: "portal\\..*" }],
          destination: "/p-host/exam/:examId",
        },
        {
          source: "/result/:attemptId",
          has: [{ type: "host", value: "portal\\..*" }],
          destination: "/p-host/result/:attemptId",
        },
        // Block direct access to internal /p-host on non-portal hosts
        {
          source: "/p-host",
          missing: [{ type: "host", value: "portal\\..*" }],
          destination: "/__not_found__",
        },
        {
          source: "/p-host/:path*",
          missing: [{ type: "host", value: "portal\\..*" }],
          destination: "/__not_found__",
        },
      ],
      // Never rewrite missing chunks into HTML. Preserve existing exam invite links.
      afterFiles: [
        { source: "/campus/:role(teacher|student|admin)/:rest*", destination: "/campus/index.html" },
        { source: "/campus/:auth(login|school|register|intro|pending)", destination: "/campus/index.html" },
      ],
    };
  },
  async headers() {
    const csp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://js.paystack.co",
      "worker-src 'self' blob:",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https://api.qrserver.com https://*.paystack.co",
      "connect-src 'self' blob: data: https://api.paystack.co https://standard.paystack.co https://checkout.paystack.com https://api.github.com",
      "frame-src 'self' https://checkout.paystack.com https://standard.paystack.co",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self' https://checkout.paystack.com",
    ].join("; ");

    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
          { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
        ],
      },
      {
        source: "/static/fonts/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/static/css/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=300, must-revalidate" },
        ],
      },
      {
        source: "/katex/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
        ],
      },
      {
        source: "/hq/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store, no-cache, must-revalidate, private" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        source: "/pay/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store, no-cache, must-revalidate, private" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        source: "/api/v1/:path*",
        headers: [
          { key: "Cache-Control", value: "no-store, no-cache, must-revalidate, private" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
      {
        source: "/(.*)",
        has: [{ type: "host", value: "portal\\..*" }],
        headers: [
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      },
    ];
  },
};

export default nextConfig;
