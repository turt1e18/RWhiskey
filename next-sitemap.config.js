module.exports = {
  siteUrl: process.env.SITE_URL || "https://turt1e18.work",
  generateRobotsTxt: true,
  generateIndexSitemap: true,
  changefreq: "weekly",
  priority: 0.7,
  sitemapSize: 5000,
  exclude: ["/admin/*", "/private", "/mood/verified"],
  robotsTxtOptions: {
    policies: [
      {
        userAgent: "*",
        allow: "/"
      }
    ],
    additionalSitemaps: []
  }
};
