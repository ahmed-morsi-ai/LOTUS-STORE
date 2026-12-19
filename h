[1mdiff --git a/next.config.ts b/next.config.ts[m
[1mindex 03f894c..60d4a95 100644[m
[1m--- a/next.config.ts[m
[1m+++ b/next.config.ts[m
[36m@@ -5,6 +5,9 @@[m [mconst withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");[m
 const nextConfig: NextConfig = {[m
   experimental: {[m
     authInterrupts: true,[m
[32m+[m[32m    serverActions: {[m
[32m+[m[32m      bodySizeLimit: "11mb",[m
[32m+[m[32m    },[m
   },[m
 };[m
 [m
