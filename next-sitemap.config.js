// 로그인해야 쓰는 화면은 검색 결과에 낼 내용이 없다. 사이트맵에서 빼고 크롤링도 막는다.
// robots.txt 는 접근 제어가 아니다 — 실제 보호는 BE 인증(anyRequest().authenticated())이 한다.
const PRIVATE_PATHS = ["/account", "/admin", "/notes", "/contribute", "/login", "/mood/verified"];

module.exports = {
  siteUrl: process.env.SITE_URL || "https://turt1e18.work",
  generateRobotsTxt: true,
  generateIndexSitemap: true,
  changefreq: "weekly",
  priority: 0.7,
  sitemapSize: 5000,
  // / 와 /random 은 /main 으로 넘기는 주소, /home 은 /main 과 같은 화면이라 사이트맵에서 뺀다.
  // 위키는 DB 문서라 정적 목록에 잡히지 않는다 → /wiki/sitemap.xml(동적)이 따로 맡는다.
  exclude: [...PRIVATE_PATHS.flatMap((p) => [p, `${p}/*`]), "/", "/home", "/random", "/wiki", "/wiki/*"],
  // 칵테일 주문 화면은 동적 렌더링이라 빌드 목록에 잡히지 않는다(운영 사이트맵에도 없었음).
  additionalPaths: async (config) => [await config.transform(config, "/cocktail")],
  robotsTxtOptions: {
    policies: [
      {
        userAgent: "*",
        allow: "/",
        disallow: [...PRIVATE_PATHS, "/wiki/search"]
      }
    ],
    additionalSitemaps: [`${process.env.SITE_URL || "https://turt1e18.work"}/wiki/sitemap.xml`]
  }
};
