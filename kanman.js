/**
 * 看漫画 (www.kanman.com) Venera 漫画源
 * 版本: 1.0.0
 * 支持发现（人气热门 / 最近更新）、27 类国漫分类筛选、关键词搜索、详情与免费高清章节原稿直连。
 * 自动过滤付费锁定章节（.lock），免登录直连，严禁配置假登录项。
 */

// [WorkBuddy] 统一中文状态码与拦截原因格式化
function __wbHttpErr(resOrStatus, extraReason) {
    const isObj = resOrStatus && typeof resOrStatus === "object";
    const status = isObj ? Number(resOrStatus.status || 0) : Number(resOrStatus || 0);
    const body = isObj && typeof resOrStatus.body === "string" ? resOrStatus.body : "";
    const hdrs = (isObj && resOrStatus.headers) || {};
    const cfMitigated = String(hdrs["cf-mitigated"] || hdrs["CF-Mitigated"] || "").toLowerCase();
    const isCfChallenge = cfMitigated.indexOf("challenge") !== -1 ||
        body.indexOf("challenge-platform") !== -1 ||
        body.indexOf("cf-browser-verification") !== -1 ||
        body.indexOf("Just a moment") !== -1 ||
        body.indexOf("__cf_chl_") !== -1;
    const suffix = extraReason ? "（" + String(extraReason).trim() + "）" : "";
    if (status === 401) {
        return "源站接口鉴权异常（HTTP 401，该站无需注册登录）：临时访问凭证可能已过期，请刷新重试" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站 Cloudflare 人机验证拦截（并非需要登录账号）：请点击「完成人机验证」或切换代理节点后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：可能是当前代理节点地区受限或触发防爬拦截，建议切换代理节点或分流" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁或当前代理 IP 被源站临时限流（如共享节点被封禁），请切换代理节点 IP 或稍后再试（HTTP 429）" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），并非软件问题，请稍后重试或切换分流" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到源站服务器，请检查网络或代理设置" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试或切换分流" + suffix;
}

class Kanman extends ComicSource {
    name = "看漫画";

    key = "kanman";

    version = "1.0.0";

    minAppVersion = "1.4.0";

    tags = ["S级", "国漫", "直连"];

    url = "https://yujunluo.github.io/venera-sources/kanman.js";

    HOST = "https://www.kanman.com";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

    headers(referer, isJson) {
        const h = {
            "User-Agent": this.UA,
            "Accept": isJson
                ? "application/json, text/javascript, */*; q=0.01"
                : "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || (this.HOST + "/"),
        };
        if (isJson) h["X-Requested-With"] = "XMLHttpRequest";
        return h;
    }

    fixUrl(u) {
        const s = String(u == null ? "" : u).trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s.replace(/^http:\/\//i, "https://");
        if (s.startsWith("//")) return "https:" + s;
        if (s.startsWith("/")) return this.HOST + s;
        return "https://" + s;
    }

    text(node) {
        return node ? String(node.text || "").replace(/\s+/g, " ").trim() : "";
    }

    cleanComicId(val) {
        const s = String(val == null ? "" : val).trim();
        const m = s.match(/(?:^|\/)(\d+)(?:\/|$)/);
        if (m) return m[1];
        const m2 = s.match(/(\d+)/);
        if (m2) return m2[1];
        throw new Error("无效的看漫画 ID: " + s);
    }

    cleanEpId(val) {
        const s = String(val == null ? "" : val).trim();
        const noQuery = s.split(/[?#]/)[0].replace(/\/+$/, "");
        const seg = noQuery.includes("/") ? noQuery.split("/").pop() : noQuery;
        const cleaned = String(seg || "").replace(/\.html$/i, "").trim();
        if (!cleaned) throw new Error("无效的章节 ID: " + s);
        return cleaned;
    }

    async getHtml(path, referer) {
        const full = /^https?:\/\//i.test(path) ? path : (this.HOST + path);
        const res = await Network.get(full, this.headers(referer, false));
        if (res.status !== 200) throw new Error(__wbHttpErr(res));
        if (typeof res.body !== "string" || !res.body.trim()) {
            throw new Error("看漫画返回空页面，请稍后重试");
        }
        return res.body;
    }

    async getJson(path, referer) {
        const full = /^https?:\/\//i.test(path) ? path : (this.HOST + path);
        const res = await Network.get(full, this.headers(referer, true));
        if (res.status !== 200) throw new Error(__wbHttpErr(res));
        try {
            return JSON.parse(res.body);
        } catch (e) {
            throw new Error("看漫画接口返回非 JSON 数据，请稍后重试");
        }
    }

    parseApiComic(item) {
        if (!item || item.comic_id == null) return null;
        const id = String(item.comic_id);
        const title = String(item.comic_name || "").trim();
        if (!title) return null;
        let cover = this.fixUrl(item.cover_img);
        if (!cover) {
            cover = `https://image.yqmh.com/mh/${id}.jpg`;
        }
        const sub = String(item.last_chapter_name || item.comic_author || "").trim();
        let tags = [];
        if (typeof item.comic_type === "string" && item.comic_type.trim()) {
            tags = item.comic_type.split("|").map(seg => {
                const parts = seg.split(",");
                return String(parts[1] || parts[0] || "").trim();
            }).filter(Boolean);
        } else if (Array.isArray(item.comic_type)) {
            tags = item.comic_type.map(t => String(t || "").trim()).filter(Boolean);
        }
        return new Comic({
            id,
            title,
            subTitle: sub,
            cover,
            tags,
            description: String(item.cartoon_desc || item.comic_desc || sub || ""),
        });
    }

    async fetchSortList(sort, categoryParam, query, page) {
        const p = page || 1;
        const size = 48;
        let qs = `orderby=${encodeURIComponent(sort || "click")}&search_key=${encodeURIComponent(query || "")}&page=${p}&size=${size}`;
        if (categoryParam) {
            qs += `&comic_sort=${encodeURIComponent(categoryParam)}`;
        }
        const json = await this.getJson(`/api/getsortlist/?${qs}`, this.HOST + "/sort/all.html");
        const arr = json?.data?.data;
        if (!Array.isArray(arr)) return [];
        const comics = [];
        const seen = new Set();
        for (const it of arr) {
            const c = this.parseApiComic(it);
            if (c && !seen.has(c.id)) {
                seen.add(c.id);
                comics.push(c);
            }
        }
        return comics;
    }

    async loadFullListWithGapSkip(sort, page) {
        const p = page || 1;
        // 源站下架条目可能在全量列表中留下空页，连续探测最多 3 个物理页确保非空
        const baseApiPage = p;
        for (let offset = 0; offset < 3; offset++) {
            const list = await this.fetchSortList(sort, null, "", baseApiPage + offset);
            if (list.length > 0) {
                return {
                    comics: list,
                    maxPage: p + 1,
                };
            }
        }
        return { comics: [], maxPage: p };
    }

    explore = [
        {
            title: "人气热门",
            type: "multiPageComicList",
            load: async (page) => this.loadFullListWithGapSkip("click", page),
        },
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => this.loadFullListWithGapSkip("date", page),
        },
    ];

    category = {
        title: "看漫画",
        parts: [
            {
                name: "漫画分类",
                type: "fixed",
                itemType: "category",
                categories: [
                    "全部", "热血", "冒险", "搞笑", "战争", "神魔", "悬疑", "社会", "恋爱",
                    "吸血", "萝莉", "霸总", "玄幻", "古风", "历史", "漫改", "游戏", "穿越",
                    "科幻", "都市", "武侠", "修真", "生活", "动作", "精品", "连载", "完结",
                ],
                categoryParams: [
                    "", "rexue", "maoxian", "gaoxiao", "zhanzhen", "shenmo", "xuanyi", "shehui", "lianai",
                    "xixue", "luoli", "bazong", "xuanhuan", "gufeng", "lishi", "mangai", "youxi", "chuanyue",
                    "kehuan", "dushi", "wuxia", "xiuzhen", "shenghuo", "dongzuo", "jingpin", "lianzai", "wanjie",
                ],
            },
        ],
        enableRankingPage: false,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const p = page || 1;
            const sort = (options && options[0]) || "click";
            const catParam = (param && String(param).trim()) ? String(param).trim() : null;
            if (!catParam || category === "全部") {
                return this.loadFullListWithGapSkip(sort, p);
            }
            const comics = await this.fetchSortList(sort, catParam, "", p);
            return {
                comics,
                maxPage: comics.length > 0 ? p + 1 : p,
            };
        },
        optionList: [
            {
                options: [
                    "click-人气排序",
                    "date-更新排序",
                    "shoucang-收藏排序",
                ],
            },
        ],
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = page || 1;
            const sort = (options && options[0]) || "click";
            const comics = await this.fetchSortList(sort, null, kw, p);
            return {
                comics,
                maxPage: comics.length >= 20 ? p + 1 : p,
            };
        },
        optionList: [
            {
                label: "排序",
                options: [
                    "click-人气排序",
                    "date-更新排序",
                    "shoucang-收藏排序",
                ],
            },
        ],
    };

    comic = {
        loadInfo: async (id) => {
            const cid = this.cleanComicId(id);
            const detailPath = `/${cid}/`;
            const html = await this.getHtml(detailPath, this.HOST + "/");
            const doc = new HtmlDocument(html);
            try {
                const meta = (prop) => {
                    const el = doc.querySelector(`meta[property="og:${prop}"]`);
                    return String(el?.attributes?.content || "").trim();
                };

                const title = this.text(doc.querySelector("div.description h1.title")) ||
                    meta("novel:book_name") ||
                    meta("title");
                if (!title || (!doc.querySelector("#j_chapter_list") && !meta("novel:book_name"))) {
                    throw new Error("该作品已被原站屏蔽或下架，暂无可用章节");
                }

                const cover = this.fixUrl(
                    meta("image") ||
                    doc.querySelector("div.cover img, img.cover")?.attributes?.["data-src"] ||
                    doc.querySelector("div.cover img, img.cover")?.attributes?.src ||
                    `https://image.yqmh.com/mh/${cid}.jpg`
                );

                const author = meta("novel:author");
                const categoryStr = meta("novel:category");
                const statusStr = meta("novel:status");
                const updateTime = meta("novel:update_time") ||
                    this.text(doc.querySelector("div.mhjj .update-date")).replace(/^[^\d]*/, "");
                const description = this.text(doc.querySelector("div.mhjj .desc-box .content")) ||
                    meta("description");

                const tags = {};
                if (author) tags["作者"] = [author];
                if (categoryStr) {
                    const genres = categoryStr.split(",").map(s => s.trim()).filter(Boolean);
                    if (genres.length) tags["题材"] = genres;
                }
                if (statusStr) tags["状态"] = [statusStr];

                // 桌面端详情页 #j_chapter_list > li.item 默认即为正序（第1话 → 最新话），跳过付费锁(.lock)章节
                const items = doc.querySelectorAll("#j_chapter_list > li.item");
                const chapters = new Map();
                for (const item of items) {
                    const cls = String(item.attributes?.class || "");
                    if (/\block\b/.test(cls)) continue;
                    const a = item.querySelector("a");
                    const href = String(a?.attributes?.href || "").trim();
                    if (!href) continue;
                    let epId;
                    try {
                        epId = this.cleanEpId(href);
                    } catch (_) {
                        continue;
                    }
                    const name = this.text(item.querySelector("p.name")) ||
                        String(a?.attributes?.title || "").trim() ||
                        this.text(a);
                    if (!name) continue;
                    if (!chapters.has(epId)) {
                        chapters.set(epId, name);
                    }
                }

                if (chapters.size === 0) {
                    throw new Error("该作品全章付费或已被原站屏蔽，暂无可用章节");
                }

                return new ComicDetails({
                    title,
                    subTitle: author,
                    cover,
                    description,
                    tags,
                    chapters,
                    updateTime,
                    url: `${this.HOST}/${cid}/`,
                });
            } finally {
                doc.dispose();
            }
        },

        loadEp: async (comicId, epId) => {
            const cid = this.cleanComicId(comicId);
            const eid = this.cleanEpId(epId);
            const chPageUrl = `${this.HOST}/${cid}/${eid}.html`;
            const json = await this.getJson(
                `/api/getchapterinfov2?comic_id=${encodeURIComponent(cid)}&chapter_newid=${encodeURIComponent(eid)}`,
                chPageUrl
            );
            const rawList = json?.data?.current_chapter?.chapter_img_list;
            const images = Array.isArray(rawList)
                ? rawList.map(u => this.fixUrl(u)).filter(u => /^https?:\/\//i.test(u))
                : [];
            if (images.length === 0) {
                throw new Error("未获取到章节图片（该章节可能需付费解锁或已被下架）");
            }
            return { images };
        },

        onImageLoad: (url, comicId, epId) => {
            let referer = this.HOST + "/";
            try {
                if (comicId && epId) {
                    referer = `${this.HOST}/${this.cleanComicId(comicId)}/${this.cleanEpId(epId)}.html`;
                }
            } catch (_) {}
            return {
                url: this.fixUrl(url),
                headers: {
                    "User-Agent": this.UA,
                    "Referer": referer,
                    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                },
            };
        },

        onThumbnailLoad: (url) => ({
            url: this.fixUrl(url),
            headers: {
                "User-Agent": this.UA,
                "Referer": this.HOST + "/",
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            },
        }),
    };
}
