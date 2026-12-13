/** @type {import('./_venera_.js')} */

const BASE_URL = "https://mycomic.com/cn";
const CDN_URL = "https://biccam.com";
const REFERER = "https://mycomic.com/";

function getBrowserProfile() {
    let platform = "windows";
    try {
        if (typeof APP !== "undefined" && APP && APP.platform) {
            platform = String(APP.platform).toLowerCase();
        }
    } catch (_) {}
    if (platform === "android") {
        return {
            ua: "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
            secChUa: '"Chromium";v="131", "Not_A Brand";v="24"',
            secChUaMobile: "?1",
            secChUaPlatform: '"Android"',
        };
    }
    if (platform === "ios") {
        return {
            ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
            secChUa: null,
            secChUaMobile: null,
            secChUaPlatform: null,
        };
    }
    return {
        ua: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        secChUa: '"Chromium";v="131", "Not_A Brand";v="24"',
        secChUaMobile: "?0",
        secChUaPlatform: '"Windows"',
    };
}

const BROWSER_PROFILE = getBrowserProfile();
const UA = BROWSER_PROFILE.ua;

function buildPageHeaders(referer) {
    const h = {
        "User-Agent": BROWSER_PROFILE.ua,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7",
        "Upgrade-Insecure-Requests": "1",
        "Sec-Fetch-Dest": "document",
        "Sec-Fetch-Mode": "navigate",
        "Sec-Fetch-Site": referer ? "same-origin" : "none",
        "Sec-Fetch-User": "?1",
    };
    if (referer) {
        h["Referer"] = referer;
    }
    if (BROWSER_PROFILE.secChUa) {
        h["Sec-Ch-Ua"] = BROWSER_PROFILE.secChUa;
        h["Sec-Ch-Ua-Mobile"] = BROWSER_PROFILE.secChUaMobile;
        h["Sec-Ch-Ua-Platform"] = BROWSER_PROFILE.secChUaPlatform;
    }
    return h;
}

const headers = buildPageHeaders(BASE_URL);

/**
 * Check if the response is a Cloudflare interactive/JS challenge page
 * @param {number} status
 * @param {string} body
 * @param {object} [respHeaders]
 * @returns {boolean}
 */
function isCloudflareChallenge(status, body, respHeaders) {
    if (respHeaders) {
        const mitigated = respHeaders["cf-mitigated"] || respHeaders["CF-Mitigated"] || "";
        if (String(mitigated).toLowerCase().indexOf("challenge") !== -1) {
            return true;
        }
    }
    const text = typeof body === "string" ? body : "";
    if (!text) return false;
    if (text.indexOf("Attention Required! | Cloudflare") !== -1 ||
        text.indexOf("Sorry, you have been blocked") !== -1) {
        return false;
    }
    if (text.indexOf("challenge-platform") !== -1 ||
        text.indexOf("cf-browser-verification") !== -1 ||
        text.indexOf("Just a moment") !== -1 ||
        text.indexOf("__cf_chl_") !== -1 ||
        text.indexOf("Enable JavaScript and cookies to continue") !== -1) {
        return true;
    }
    return false;
}

function formatMyComicHttpError(resp) {
    const status = resp ? resp.status : 0;
    const body = resp && typeof resp.body === "string" ? resp.body : "";
    if (isCloudflareChallenge(status, body, resp && resp.headers)) {
        return "触发网站 Cloudflare 人机验证拦截（该站无需注册登录账号）：请点击下方「完成人机验证」在内置网页停留几秒通过验证后返回即可恢复。";
    }
    if (status === 403) {
        if (body.indexOf("Attention Required! | Cloudflare") !== -1 || body.indexOf("Sorry, you have been blocked") !== -1) {
            return "访问被源站 Cloudflare 安全策略拒绝（HTTP 403，该站无需注册登录账号）：当前代理节点 IP 被源站封禁或地区受限，请切换其他代理节点或家宽网络后重试";
        }
        return "访问被源站拒绝（HTTP 403，该站无需注册登录账号）：可能是当前代理节点地区受限或触发防爬拦截，建议切换代理节点后重试";
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）";
    }
    if (status === 429) {
        return "请求过于频繁或当前代理 IP 被源站临时限流（HTTP 429），请切换代理节点 IP 或稍后再试";
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），并非软件问题，请稍后重试";
    }
    return "请求源站失败（HTTP " + status + "），请检查网络连接后重试";
}

/**
 * Wrapper for Network.get that detects Cloudflare challenges & HTTP errors
 * @param {string} url
 * @param {string} [referer]
 * @returns {Promise<{status: number, headers: object, body: string}>}
 */
async function fetchWithCFCheck(url, referer) {
    const resp = await Network.get(url, buildPageHeaders(referer || BASE_URL));
    if (isCloudflareChallenge(resp.status, resp.body, resp.headers) || resp.status !== 200) {
        throw formatMyComicHttpError(resp);
    }
    return resp;
}

/**
 * Extract meta tag content from raw HTML
 * @param {string} html
 * @param {string} name - meta name or property (e.g. "description", "og:title")
 * @returns {string|null}
 */
function getMetaContent(html, name) {
    // pattern 1: <meta name="x" content="y"> or <meta property="x" content="y">
    let m = new RegExp(
        "<meta[^>]*?(?:name|property)=['\"]" + escapeRegex(name) + "['\"][^>]*?content=['\"]([^'\"]*)['\"]",
        "i"
    ).exec(html);
    if (m) return m[1];
    // pattern 2: <meta content="y" name="x"> or <meta content="y" property="x">
    m = new RegExp(
        "<meta[^>]*?content=['\"]([^'\"]*)['\"][^>]*?(?:name|property)=['\"]" + escapeRegex(name) + "['\"]",
        "i"
    ).exec(html);
    if (m) return m[1];
    return null;
}

function escapeRegex(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Parse comic list from an HtmlDocument
 * Finds all <a> links to /cn/comics/{id} that contain an <img> with a CDN cover
 * @param {HtmlDocument} doc
 * @returns {Comic[]}
 */
function parseComicList(doc) {
    const links = doc.querySelectorAll("a[href*='/cn/comics/']");
    const comics = [];
    const seen = new Set();

    links.forEach((a) => {
        const href = a.attributes["href"] || "";
        const match = /\/cn\/comics\/(\d+)/.exec(href);
        if (!match) return;
        const id = match[1];
        if (seen.has(id)) return;

        const img = a.querySelector("img");
        if (!img) return;

        // Cover: prefer data-src (lazy-loaded), fallback to src
        let cover = img.attributes["data-src"] || img.attributes["src"] || "";
        if (!cover || cover.indexOf("biccam.com/comics/") === -1) return;

        // Title from alt attribute
        const title = (img.attributes["alt"] || "").trim() || id;

        // Latest chapter info
        let description = "";
        const chapterDiv = a.querySelector("div.truncate");
        if (chapterDiv) {
            description = chapterDiv.text.trim();
        }

        seen.add(id);
        comics.push(
            new Comic({
                id: id,
                title: title,
                cover: cover,
                description: description,
                language: "zh-Hans",
            })
        );
    });

    return comics;
}

/**
 * Extract max page number from pagination links in raw HTML
 * @param {string} html
 * @returns {number}
 */
function parseMaxPage(html) {
    const pageMatches = html.match(/(?:href="[^"]*page=)(\d+)/g);
    if (!pageMatches) return 1;
    let max = 1;
    pageMatches.forEach((m) => {
        const n = parseInt(m.replace(/.*page=/, ""), 10);
        if (!isNaN(n) && n > max) max = n;
    });
    return max;
}

/**
 * Build a comics listing URL with optional filters
 * @param {number} page
 * @param {string} sort - sort param (e.g. "-update", "-views", "-id")
 * @param {string} q - search keyword
 * @param {string} filterType - "tag" | "country" | "audience" | "year" | "end"
 * @param {string} filterValue - filter value
 * @returns {string}
 */
function buildComicsUrl(page, sort, q, filterType, filterValue) {
    const params = [];
    if (q) params.push("q=" + encodeURIComponent(q));
    if (sort) params.push("sort=" + sort);
    if (filterType && filterValue) {
        params.push("filter[" + filterType + "]=" + filterValue);
    }
    if (page && page > 1) params.push("page=" + page);
    const query = params.join("&");
    return BASE_URL + "/comics" + (query ? "?" + query : "");
}

// [WorkBuddy] 统一注入与当前设备平台一致的浏览器请求头，保证 WebView cf_clearance Cookie 与 UA 严格一致
const __WB_UA__ = UA;
const __WB_get__ = Network.get;
const __WB_post__ = Network.post;
Network.get = (url, hdrs) => __WB_get__.call(Network, url, { "User-Agent": __WB_UA__, "Accept-Language": "zh-CN,zh;q=0.9", ...(hdrs || {}) });
Network.post = (url, hdrs, data) => __WB_post__.call(Network, url, { "User-Agent": __WB_UA__, "Accept-Language": "zh-CN,zh;q=0.9", ...(hdrs || {}) }, data);

class MyComic extends ComicSource {
    name = "MYCOMIC";

    key = "mycomic";

    version = "1.1.3";

    tags = ["S级", "日漫"];

    minAppVersion = "1.4.6";

    url = "https://yujunluo.github.io/venera-sources/mycomic.js";

    init() {
        // Check if cf_clearance cookie exists; if not, the user may need to "login"
        const cookies = Network.getCookies("https://mycomic.com");
        let hasCfClearance = false;
        if (cookies && cookies.length > 0) {
            for (let i = 0; i < cookies.length; i++) {
                if (cookies[i].name === "cf_clearance") {
                    hasCfClearance = true;
                    break;
                }
            }
        }
        if (!hasCfClearance) {
            console.log("[MyComic] No cf_clearance cookie found. User may need to login.");
        }
    }

    // ==================== Account (Cloudflare bypass) ====================

    account = {
        // Method 1: WebView login - opens mycomic.com in a real browser engine
        // The browser will automatically solve Cloudflare's JS challenge,
        // and the resulting cf_clearance cookie will be stored for Network requests.
        loginWithWebview: {
            url: "https://mycomic.com/cn",
            checkStatus: (url, title) => {
                // Cloudflare challenge page has title "Just a moment..." or similar
                // After the challenge is passed, the real site loads
                if (!url || !title) return false;
                if (title.indexOf("moment") !== -1) return false;
                if (title.indexOf("Cloudflare") !== -1) return false;
                if (title.indexOf("challenge") !== -1) return false;
                // Success: we're on the actual mycomic.com page
                if (url.indexOf("mycomic.com") !== -1) return true;
                return false;
            },
            onLoginSuccess: () => {
                // Cookies from WebView should be synced with Network API automatically.
                // Log for debugging.
                const cookies = Network.getCookies("https://mycomic.com");
                console.log("[MyComic] Login success. Cookies: " + (cookies ? cookies.length : 0));
            },
        },

        // Method 2: Manual cookie input - user can paste cf_clearance value
        // obtained from their browser's dev tools
        loginWithCookies: {
            fields: ["cf_clearance"],
            validate: async (values) => {
                if (!values || !values[0]) return false;
                // Set the cf_clearance cookie
                Network.setCookies("https://mycomic.com", [
                    new Cookie({
                        name: "cf_clearance",
                        value: values[0],
                        domain: ".mycomic.com",
                    }),
                ]);
                // Validate by trying to fetch the homepage
                try {
                    const resp = await Network.get(
                        "https://mycomic.com/cn",
                        headers
                    );
                    return resp.status === 200 &&
                        !isCloudflareChallenge(resp.status, resp.body);
                } catch (e) {
                    return false;
                }
            },
        },

        logout: () => {
            Network.deleteCookies("https://mycomic.com");
        },

        registerWebsite: null,
    };

    // ==================== Explore ====================

    explore = [
        {
            title: "最新上架",
            type: "multiPageComicList",
            load: async (page) => {
                if (!page) page = 1;
                const url = buildComicsUrl(page, "-id");
                const referer = page > 1 ? buildComicsUrl(page - 1, "-id") : BASE_URL;
                const resp = await fetchWithCFCheck(url, referer);
                const doc = new HtmlDocument(resp.body);
                const comics = parseComicList(doc);
                const maxPage = parseMaxPage(resp.body);
                return { comics, maxPage };
            },
        },
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => {
                if (!page) page = 1;
                const url = buildComicsUrl(page, "-update");
                const referer = page > 1 ? buildComicsUrl(page - 1, "-update") : BASE_URL;
                const resp = await fetchWithCFCheck(url, referer);
                const doc = new HtmlDocument(resp.body);
                const comics = parseComicList(doc);
                const maxPage = parseMaxPage(resp.body);
                return { comics, maxPage };
            },
        },
        {
            title: "最高人气",
            type: "multiPageComicList",
            load: async (page) => {
                if (!page) page = 1;
                const url = buildComicsUrl(page, "-views");
                const referer = page > 1 ? buildComicsUrl(page - 1, "-views") : BASE_URL;
                const resp = await fetchWithCFCheck(url, referer);
                const doc = new HtmlDocument(resp.body);
                const comics = parseComicList(doc);
                const maxPage = parseMaxPage(resp.body);
                return { comics, maxPage };
            },
        },
    ];

    // ==================== Category ====================

    category = {
        title: "MYCOMIC",
        parts: [
            {
                name: "作品类型",
                type: "fixed",
                categories: [
                    "魔幻", "魔法", "热血", "冒险", "悬疑", "侦探", "爱情",
                    "校园", "搞笑", "四格", "科幻", "神鬼", "舞蹈", "音乐",
                    "百合", "后宫", "机战", "格斗", "恐怖", "萌系", "武侠",
                    "社会", "历史", "耽美", "励志", "职场", "生活", "治愈",
                    "伪娘", "黑道", "战争", "竞技", "体育", "美食", "腐女",
                    "宅男", "推理", "杂志",
                ],
                itemType: "category",
                categoryParams: [
                    "tag:mohuan", "tag:mofa", "tag:rexue", "tag:maoxian",
                    "tag:xuanyi", "tag:zhentan", "tag:aiqing", "tag:xiaoyuan",
                    "tag:gaoxiao", "tag:sige", "tag:kehuan", "tag:shengui",
                    "tag:wudao", "tag:yinyue", "tag:baihe", "tag:hougong",
                    "tag:jizhan", "tag:gedou", "tag:kongbu", "tag:mengxi",
                    "tag:wuxia", "tag:shehui", "tag:lishi", "tag:danmei",
                    "tag:lizhi", "tag:zhichang", "tag:shenghuo", "tag:zhiyu",
                    "tag:weiniang", "tag:heidao", "tag:zhanzheng", "tag:jingji",
                    "tag:tiyu", "tag:meishi", "tag:funv", "tag:zhainan",
                    "tag:tuili", "tag:zazhi",
                ],
            },
            {
                name: "作品地区",
                type: "fixed",
                categories: ["日本", "港台", "欧美", "内地", "韩国", "其他"],
                itemType: "category",
                categoryParams: [
                    "country:japan", "country:hongkong", "country:europe",
                    "country:china", "country:korea", "country:other",
                ],
            },
            {
                name: "适合受众",
                type: "fixed",
                categories: ["少女", "少年", "青年", "儿童", "通用"],
                itemType: "category",
                categoryParams: [
                    "audience:shaonv", "audience:shaonian", "audience:qingnian",
                    "audience:ertong", "audience:tongyong",
                ],
            },
            {
                name: "出品年份",
                type: "fixed",
                categories: [
                    "2026", "2025", "2024", "2023", "2022", "2021",
                    "2020", "2019", "2018", "2017", "2016", "2015",
                    "2014", "2013", "2012", "2011", "2010",
                    "00年代", "90年代", "80年代", "70年代或更早",
                ],
                itemType: "category",
                categoryParams: [
                    "year:2026", "year:2025", "year:2024", "year:2023",
                    "year:2022", "year:2021", "year:2020", "year:2019",
                    "year:2018", "year:2017", "year:2016", "year:2015",
                    "year:2014", "year:2013", "year:2012", "year:2011",
                    "year:2010", "year:200x", "year:199x", "year:198x",
                    "year:197x",
                ],
            },
            {
                name: "目前进度",
                type: "fixed",
                categories: ["连载中", "已完结"],
                itemType: "category",
                categoryParams: ["end:0", "end:1"],
            },
        ],
        enableRankingPage: true,
    };

    // ==================== Category Comics ====================

    categoryComics = {
        load: async (category, param, options, page) => {
            if (!page) page = 1;

            // Parse filter type and value from param (format: "type:value")
            let filterType = null;
            let filterValue = null;
            let sort = "-id";

            if (param) {
                const parts = param.split(":");
                if (parts.length >= 2) {
                    filterType = parts[0];
                    filterValue = parts.slice(1).join(":");
                }
            }

            // Get sort option
            if (options && options.length > 0 && options[0]) {
                sort = options[0];
            }

            const url = buildComicsUrl(page, sort, null, filterType, filterValue);
            const referer = page > 1 ? buildComicsUrl(page - 1, sort, null, filterType, filterValue) : BASE_URL + "/comics";
            const resp = await fetchWithCFCheck(url, referer);

            const doc = new HtmlDocument(resp.body);
            const comics = parseComicList(doc);
            const maxPage = parseMaxPage(resp.body);

            return { comics, maxPage };
        },

        optionList: [
            {
                options: [
                    "-id-最新上架",
                    "-update-最近更新",
                    "-views-最高人气",
                ],
            },
        ],

        ranking: {
            options: [
                "-views-历史排行",
                "-week-週排行",
                "-month-月排行",
            ],
            load: async (option, page) => {
                if (!page) page = 1;
                const sort = option || "-views";
                const url =
                    BASE_URL +
                    "/rank?sort=" +
                    sort +
                    (page > 1 ? "&page=" + page : "");
                const referer =
                    page > 1
                        ? BASE_URL + "/rank?sort=" + sort + (page - 1 > 1 ? "&page=" + (page - 1) : "")
                        : BASE_URL;
                const resp = await fetchWithCFCheck(url, referer);

                const doc = new HtmlDocument(resp.body);
                const comics = parseComicList(doc);
                const maxPage = parseMaxPage(resp.body);

                return { comics, maxPage };
            },
        },
    };

    // ==================== Search ====================

    search = {
        load: async (keyword, options, page) => {
            if (!page) page = 1;
            const kw = (keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };

            let sort = null;
            if (options && options.length > 0 && options[0]) {
                sort = options[0];
            }

            const url = buildComicsUrl(page, sort, kw);
            const referer = page > 1 ? buildComicsUrl(page - 1, sort, kw) : BASE_URL + "/comics";
            const resp = await fetchWithCFCheck(url, referer);

            const doc = new HtmlDocument(resp.body);
            const comics = parseComicList(doc);
            const maxPage = parseMaxPage(resp.body);

            return { comics, maxPage };
        },

        optionList: [
            {
                type: "select",
                options: [
                    "-id-最新上架",
                    "-update-最近更新",
                    "-views-最高人气",
                ],
                label: "排序",
                default: null,
            },
        ],

        enableTagsSuggestions: false,
    };

    // ==================== Comic Detail ====================

    comic = {
        loadInfo: async (id) => {
            const url = BASE_URL + "/comics/" + id;
            const resp = await fetchWithCFCheck(url, BASE_URL + "/comics");

            const html = resp.body;
            const doc = new HtmlDocument(html);

            // Parse meta tags
            let title = getMetaContent(html, "og:title") || id;
            title = title.replace(/\s*-\s*MYCOMIC.*$/, "").trim();

            const description = getMetaContent(html, "description") || "";
            const author = getMetaContent(html, "author") || "";
            const cover =
                getMetaContent(html, "og:image") ||
                CDN_URL + "/comics/" + id + ".jpg";
            const keywords = getMetaContent(html, "keywords") || "";

            // Parse tags from filter links on the page
            const tags = new Map();
            const tagLinks = doc.querySelectorAll(
                "a[href*='filter%5Btag%5D']"
            );
            const tagNames = [];
            tagLinks.forEach((a) => {
                const text = a.text.trim();
                if (text) tagNames.push(text);
            });
            if (tagNames.length) tags.set("类型", tagNames);

            // Parse additional info from keywords
            const keywordList = keywords
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean);
            if (author) tags.set("作者", [author]);

            // Try to extract country and audience from keywords
            const countryMap = {
                日本: "日本",
                内地: "内地",
                韩国: "韩国",
                欧美: "欧美",
                港台: "港台",
                其他: "其他",
            };
            const audienceMap = {
                少年: "少年",
                少女: "少女",
                青年: "青年",
                儿童: "儿童",
                通用: "通用",
            };
            const countries = [];
            const audiences = [];
            keywordList.forEach((kw) => {
                if (countryMap[kw]) countries.push(kw);
                if (audienceMap[kw]) audiences.push(kw);
            });
            if (countries.length) tags.set("地区", countries);
            if (audiences.length) tags.set("受众", audiences);

            // Parse chapter list from Alpine.js x-data
            // The x-data attribute contains: chapters: [{"id":96338,"title":"第16回"}, ...]
            const chapters = new Map();
            const chapterMatch = /chapters:\s*(\[[\s\S]*?\])/.exec(html);
            if (chapterMatch) {
                try {
                    const chapterList = JSON.parse(chapterMatch[1]);
                    chapterList.forEach((ch) => {
                        chapters.set(String(ch.id), ch.title);
                    });
                } catch (e) {
                    // Fallback: try to find chapter links in the page
                    const chapterLinks = doc.querySelectorAll(
                        "a[href*='/cn/chapters/']"
                    );
                    chapterLinks.forEach((a) => {
                        const href = a.attributes["href"] || "";
                        const m = /\/cn\/chapters\/(\d+)/.exec(href);
                        if (m) {
                            const chTitle = a.text.trim();
                            if (chTitle && !chapters.has(m[1])) {
                                chapters.set(m[1], chTitle);
                            }
                        }
                    });
                }
            }

            return new ComicDetails({
                title: title,
                cover: cover,
                description: description,
                tags: tags,
                chapters: chapters,
                thumbnails: [cover],
                url: url,
                uploader: author || undefined,
            });
        },

        loadEp: async (comicId, epId) => {
            if (!epId) {
                throw "章节 ID 为空，无法加载章节图片";
            }
            const url = BASE_URL + "/chapters/" + epId;
            const referer = comicId ? BASE_URL + "/comics/" + comicId : BASE_URL;
            const resp = await fetchWithCFCheck(url, referer);

            const doc = new HtmlDocument(resp.body);
            // Chapter images have class "page" and src or data-src from biccam.com/chapters/
            const imgs = doc.querySelectorAll("img.page");
            const images = [];

            if (imgs.length > 0) {
                imgs.forEach((img) => {
                    let src =
                        img.attributes["data-src"] ||
                        img.attributes["src"] ||
                        "";
                    if (src && src.indexOf("biccam.com/chapters/") !== -1) {
                        images.push(src);
                    }
                });
            }

            // Fallback: find all imgs with src containing biccam.com/chapters/
            if (images.length === 0) {
                const allImgs = doc.querySelectorAll("img");
                allImgs.forEach((img) => {
                    let src =
                        img.attributes["data-src"] ||
                        img.attributes["src"] ||
                        "";
                    if (src && src.indexOf("biccam.com/chapters/") !== -1) {
                        images.push(src);
                    }
                });
            }

            return { images: images };
        },

        onImageLoad: (url, comicId, epId) => {
            return {
                url: url,
                headers: {
                    "Referer": REFERER,
                    "User-Agent": UA,
                    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
                    "Sec-Fetch-Dest": "image",
                    "Sec-Fetch-Mode": "no-cors",
                    "Sec-Fetch-Site": "cross-site",
                },
            };
        },

        onThumbnailLoad: (url) => {
            return {
                url: url,
                headers: {
                    "Referer": REFERER,
                    "User-Agent": UA,
                    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                    "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
                    "Sec-Fetch-Dest": "image",
                    "Sec-Fetch-Mode": "no-cors",
                    "Sec-Fetch-Site": "cross-site",
                },
            };
        },

        onClickTag: (namespace, tag) => {
            return {
                page: "search",
                attributes: {
                    keyword: tag,
                },
            };
        },

        link: {
            domains: ["mycomic.com"],
            linkToId: (url) => {
                const m = /https?:\/\/(?:www\.)?mycomic\.com\/(?:cn\/)?comics\/(\d+)/.exec(
                    url
                );
                if (!m) return null;
                return m[1];
            },
        },
    };
}
