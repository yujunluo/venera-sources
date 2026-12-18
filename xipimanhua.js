/**
 * 嬉皮漫畫 (m.hipmh.com) Venera 漫画源
 * 版本: 1.0.0
 * 接口: https://hipapi1.s3file.top | 阅读器: https://reader.hipmh.top
 * 默认启用高速線路2 Cloudflare 图床 (https://hip-cf-1.s3imgs.top)，支持在源设置中切换线路，并内置图片加载失败自动切线回退。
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
        return "触发网站 Cloudflare 人机验证拦截（并非需要登录账号）：请切换代理节点或直连网络后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：可能是当前节点受限或触发防爬拦截，建议切换网络节点或图床线路" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁触发嬉皮漫畫接口限流（HTTP 429）：请稍候数秒后重试或切换代理节点 IP" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），并非软件问题，请稍后重试或切换图床线路" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到嬉皮漫畫接口服务器，请检查网络或代理设置" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试或切换线路" + suffix;
}

class XipiManhua extends ComicSource {
    name = "嬉皮漫畫";

    key = "xipimanhua";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "综合", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/xipimanhua.js";

    WEB_HOST = "https://m.hipmh.com";

    API_HOST = "https://hipapi1.s3file.top";

    READER_HOST = "https://reader.hipmh.top";

    COVER_HOST = "https://cover.s3imgs.top";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    IMAGE_URLS = {
        line1: "https://hip-tx-1.s3imgs.top",
        line1s: "https://hip-tx-s1.s3imgs.top",
        line2: "https://hip-cf-1.s3imgs.top",
        line2s: "https://hip-cf-s1.s3imgs.top",
    };

    settings = {
        line: {
            title: "图床线路",
            type: "select",
            options: [
                { value: "line2", text: "線路2（高速 Cloudflare 推荐）" },
                { value: "line1", text: "線路1（备用源站节点）" },
            ],
            default: "line2",
        },
    };

    apiHeaders(isReader) {
        const origin = isReader ? this.READER_HOST : this.WEB_HOST;
        return {
            "User-Agent": this.UA,
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "zh-CN,zh-TW;q=0.9,zh;q=0.8,en;q=0.7",
            "Origin": origin,
            "Referer": origin + "/",
        };
    }

    async apiGet(pathAndQuery, isReader) {
        const res = await Network.get(this.API_HOST + pathAndQuery, this.apiHeaders(isReader));
        if (res.status !== 200) {
            throw new Error(__wbHttpErr(res));
        }
        let payload;
        try {
            payload = JSON.parse(res.body);
        } catch (e) {
            throw new Error("嬉皮漫畫接口返回格式异常，无法解析 JSON 数据");
        }
        if (!payload || payload.data == null) {
            const msg = payload && payload.message ? String(payload.message) : "接口未返回有效数据";
            throw new Error("嬉皮漫畫接口错误：" + msg);
        }
        return payload.data;
    }

    extractMid(raw) {
        const s = String(raw == null ? "" : raw).trim();
        if (!s) throw new Error("无效的漫画 ID");
        const mWorks = s.match(/\/works\/([^/?#]+)/i);
        const token = mWorks ? mWorks[1] : s;
        const mid = token.split("-")[0].trim();
        if (!mid) throw new Error("无法解析漫画 ID: " + s);
        return mid;
    }

    fixCover(coverPath) {
        const s = String(coverPath == null ? "" : coverPath).trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.startsWith("//")) return "https:" + s;
        return this.COVER_HOST + (s.startsWith("/") ? s : "/" + s);
    }

    b64UrlDecode(b64url) {
        const clean = String(b64url || "").replace(/-/g, "+").replace(/_/g, "/");
        const padLen = (4 - (clean.length % 4)) % 4;
        const padded = clean + "=".repeat(padLen);
        return Convert.decodeUtf8(Convert.decodeBase64(padded));
    }

    b64UrlEncode(text) {
        return Convert.encodeBase64(Convert.encodeUtf8(String(text || "")))
            .replace(/\+/g, "-")
            .replace(/\//g, "_")
            .replace(/=+$/, "");
    }

    decodeChapterImages(encoded) {
        let body = String(encoded || "");
        if (body.startsWith("qM9")) body = body.slice(3);
        if (body.endsWith("Z7")) body = body.slice(0, -2);
        const tailLen = Math.trunc((body.length - 5) / 3);
        const headLen = Math.trunc((body.length - 5 - tailLen) / 2);
        const head = body.slice(0, headLen);
        const mid = body.slice(headLen + 2, body.length - 3 - tailLen);
        const tail = tailLen > 0 ? body.slice(body.length - tailLen) : "";
        const comb = tail + head + mid;
        let blocks = "";
        for (let i = 0, idx = 0; i < comb.length; i += 7, idx++) {
            const chunk = comb.slice(i, i + 7);
            blocks += (idx % 2 === 1) ? chunk.split("").reverse().join("") : chunk;
        }
        const ENC = "_-9876543210abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
        const DEC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
        let b64 = "";
        for (let i = 0; i < blocks.length; i++) {
            const p = ENC.indexOf(blocks[i]);
            if (p < 0) throw new Error("章节图片列表解码失败：未知编码字符");
            b64 += DEC[p];
        }
        const list = JSON.parse(this.b64UrlDecode(b64));
        if (!Array.isArray(list)) throw new Error("章节图片列表解码结果不是数组");
        return list;
    }

    decoyIndex(size, orderId, sid) {
        if (!size || size <= 0) return null;
        const s = BigInt(size);
        const sidB = BigInt(sid || 0);
        const ordB = BigInt(orderId || 0);
        const fSid = BigInt("0x9E3779B1");
        const fSize = BigInt("0x85EBCA6B");
        let key = ((sidB * fSid) ^ (s * fSize)) % s;
        if (key < BigInt(0)) key += s;
        const idx = ordB ^ key;
        if (idx >= BigInt(0) && idx < s) {
            return Number(idx);
        }
        return null;
    }

    parseComicItem(item) {
        if (!item || typeof item !== "object") return null;
        const rawId = item.mid || item.id || "";
        if (!rawId) return null;
        const mid = this.extractMid(rawId);
        const title = String(item.title || "").trim();
        if (!title) return null;
        const cover = this.fixCover(item.vertical_image_url || item.cover_image_url || "");
        const desc = item.description ? String(item.description).replace(/\s+/g, " ").trim() : "";
        return new Comic({
            id: mid,
            title: title,
            cover: cover,
            description: desc,
            tags: [],
        });
    }

    async fetchMangaList(page, sort, category, genre, status) {
        const p = Number(page) > 0 ? Number(page) : 1;
        const s = sort || "popular";
        const qs = [];
        if (category) qs.push("category=" + encodeURIComponent(category));
        if (genre) qs.push("genre=" + encodeURIComponent(genre));
        if (status && status !== "all") qs.push("status=" + encodeURIComponent(status));
        qs.push("sort=" + encodeURIComponent(s));
        qs.push("page=" + p);
        qs.push("per_page=18");
        if (s !== "popular") qs.push("_=" + Date.now());

        const data = await this.apiGet("/v1/mangas?" + qs.join("&"), false);
        const items = Array.isArray(data.items) ? data.items : [];
        const comics = [];
        const seen = new Set();
        for (const it of items) {
            const c = this.parseComicItem(it);
            if (c && !seen.has(c.id)) {
                seen.add(c.id);
                comics.push(c);
            }
        }
        const totalPages = Number(data.total_pages) > 0 ? Math.trunc(Number(data.total_pages)) : 1;
        return { comics: comics, maxPage: totalPages };
    }

    explore = [
        {
            title: "精选发现",
            type: "singlePageWithMultiPart",
            load: async () => {
                const [hot, updated, latest] = await Promise.all([
                    this.fetchMangaList(1, "popular"),
                    this.fetchMangaList(1, "updated"),
                    this.fetchMangaList(1, "latest"),
                ]);
                const out = {};
                if (hot.comics.length) out["热门精选"] = hot.comics;
                if (updated.comics.length) out["最近更新"] = updated.comics;
                if (latest.comics.length) out["最新上架"] = latest.comics;
                return out;
            },
        },
        {
            title: "热门漫画",
            type: "multiPageComicList",
            load: async (page) => this.fetchMangaList(page, "popular"),
        },
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => this.fetchMangaList(page, "updated"),
        },
    ];

    category = {
        title: "漫画分类",
        parts: [
            {
                name: "地区分类",
                type: "fixed",
                categories: [
                    { label: "全部", target: { page: "category", attributes: { category: "全部", param: "all" } } },
                    { label: "韩漫", target: { page: "category", attributes: { category: "韩漫", param: "cat:1" } } },
                    { label: "国漫", target: { page: "category", attributes: { category: "国漫", param: "cat:2" } } },
                    { label: "日漫", target: { page: "category", attributes: { category: "日漫", param: "cat:3" } } },
                ],
            },
            {
                name: "题材类型",
                type: "fixed",
                categories: [
                    { label: "剧情", target: { page: "category", attributes: { category: "剧情", param: "genre:3" } } },
                    { label: "穿越", target: { page: "category", attributes: { category: "穿越", param: "genre:20" } } },
                    { label: "玄幻", target: { page: "category", attributes: { category: "玄幻", param: "genre:27" } } },
                    { label: "大女主", target: { page: "category", attributes: { category: "大女主", param: "genre:30" } } },
                    { label: "复仇", target: { page: "category", attributes: { category: "复仇", param: "genre:31" } } },
                    { label: "逆袭", target: { page: "category", attributes: { category: "逆袭", param: "genre:32" } } },
                    { label: "冒险", target: { page: "category", attributes: { category: "冒险", param: "genre:38" } } },
                    { label: "武侠", target: { page: "category", attributes: { category: "武侠", param: "genre:39" } } },
                    { label: "动作", target: { page: "category", attributes: { category: "动作", param: "genre:40" } } },
                    { label: "宫斗", target: { page: "category", attributes: { category: "宫斗", param: "genre:44" } } },
                    { label: "重生", target: { page: "category", attributes: { category: "重生", param: "genre:46" } } },
                    { label: "异能", target: { page: "category", attributes: { category: "异能", param: "genre:51" } } },
                    { label: "系统", target: { page: "category", attributes: { category: "系统", param: "genre:67" } } },
                    { label: "大人系", target: { page: "category", attributes: { category: "大人系", param: "genre:288" } } },
                ],
            },
        ],
        enableRankingPage: true,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const pStr = String(param || "");
            let catId = null;
            let genreId = null;
            if (pStr.startsWith("cat:")) catId = pStr.slice(4);
            else if (pStr.startsWith("genre:")) genreId = pStr.slice(6);

            const sort = (options && options[0]) ? options[0] : "popular";
            const status = (options && options[1]) ? options[1] : "all";
            return this.fetchMangaList(page, sort, catId, genreId, status);
        },
        optionList: [
            {
                label: "排序",
                options: [
                    "popular-热门",
                    "updated-更新",
                    "latest-最新",
                ],
            },
            {
                label: "状态",
                options: [
                    "all-全部",
                    "ongoing-连载中",
                    "completed-已完结",
                ],
            },
        ],
        ranking: {
            options: [
                "popular-热门榜",
                "updated-更新榜",
                "latest-新作榜",
            ],
            load: async (option, page) => this.fetchMangaList(page, option || "popular"),
        },
    };

    search = {
        load: async (keyword, options, page) => {
            const q = String(keyword || "").trim();
            if (!q) return this.fetchMangaList(page, "popular");
            const p = Number(page) > 0 ? Number(page) : 1;
            const data = await this.apiGet(
                "/v1/search?q=" + encodeURIComponent(q) + "&page=" + p + "&page_size=20",
                false
            );
            const rows = Array.isArray(data.data) ? data.data : [];
            const comics = [];
            const seen = new Set();
            for (const it of rows) {
                const c = this.parseComicItem(it);
                if (c && !seen.has(c.id)) {
                    seen.add(c.id);
                    comics.push(c);
                }
            }
            const totalPages = Number(data.total_pages) > 0 ? Math.trunc(Number(data.total_pages)) : 1;
            return { comics: comics, maxPage: totalPages };
        },
        optionList: [],
    };

    async fetchChapterPage(mid, page, cacheBuster) {
        return this.apiGet(
            "/v1/manga/chapters?mid=" + encodeURIComponent(mid) +
            "&page=" + page +
            "&per_page=50&order=desc&_=" + cacheBuster,
            false
        );
    }

    async fetchAllChapters(mid) {
        const ts = String(Date.now());
        const first = await this.fetchChapterPage(mid, 1, ts);
        const totalPages = Number(first.total_pages) > 1 ? Math.trunc(Number(first.total_pages)) : 1;
        const allItems = Array.isArray(first.items) ? first.items.slice() : [];
        if (totalPages > 1) {
            const batchSize = 4;
            for (let start = 2; start <= totalPages; start += batchSize) {
                const tasks = [];
                for (let p = start; p < start + batchSize && p <= totalPages; p++) {
                    tasks.push(this.fetchChapterPage(mid, p, ts));
                }
                const pages = await Promise.all(tasks);
                for (const pg of pages) {
                    if (Array.isArray(pg.items)) {
                        for (const ch of pg.items) allItems.push(ch);
                    }
                }
            }
        }
        return allItems;
    }

    comic = {
        loadInfo: async (id) => {
            const mid = this.extractMid(id);
            const [info, chItems] = await Promise.all([
                this.apiGet("/v1/manga?mid=" + encodeURIComponent(mid), false),
                this.fetchAllChapters(mid),
            ]);

            const title = String(info.title || "").trim();
            if (!title) throw new Error("漫画详情缺少标题");
            const cover = this.fixCover(info.vertical_image_url || info.cover_image_url || "");

            const authors = Array.isArray(info.authors)
                ? info.authors.map(a => String(a && a.name ? a.name : "").trim()).filter(Boolean)
                : [];
            const uniqAuthors = [...new Set(authors)];

            const tagPool = [];
            for (const key of ["categories", "genres", "tags"]) {
                if (Array.isArray(info[key])) {
                    for (const t of info[key]) {
                        const nm = String(t && t.name ? t.name : "").trim();
                        if (nm && tagPool.indexOf(nm) === -1) tagPool.push(nm);
                    }
                }
            }

            const statusMap = {
                ongoing: "连载中",
                completed: "已完结",
                hiatus: "休刊中",
            };
            const statusText = statusMap[String(info.status || "").toLowerCase()] || "";

            const tags = {};
            if (uniqAuthors.length) tags["作者"] = uniqAuthors;
            if (tagPool.length) tags["题材"] = tagPool;
            if (statusText) tags["状态"] = [statusText];

            let description = String(info.description || "").trim();
            if (Array.isArray(info.alt_titles)) {
                const alts = info.alt_titles
                    .map(s => String(s || "").trim())
                    .filter(s => s && s !== title);
                if (alts.length) {
                    description = (description ? description + "\n\n" : "") + "别名：" + alts.join(" / ");
                }
            }

            // 接口按 order=desc 返回最新 -> 最早，反转为最早 -> 最新阅读正序
            const chapters = {};
            let latestTime = "";
            if (chItems.length > 0 && chItems[0].updated_at) {
                latestTime = String(chItems[0].updated_at).slice(0, 10);
            }
            for (let i = chItems.length - 1; i >= 0; i--) {
                const ch = chItems[i];
                const hid = String(ch && ch.hid ? ch.hid : "").trim();
                const chTitle = String(ch && ch.title ? ch.title : "").trim() || ("第" + (chItems.length - i) + "话");
                if (hid && !Object.prototype.hasOwnProperty.call(chapters, hid)) {
                    chapters[hid] = chTitle;
                }
            }
            if (Object.keys(chapters).length === 0) {
                throw new Error("该作品暂无可用章节");
            }

            return new ComicDetails({
                title: title,
                subtitle: uniqAuthors.join(", "),
                cover: cover,
                description: description,
                tags: tags,
                chapters: chapters,
                updateTime: latestTime,
                url: this.WEB_HOST + "/works/" + mid,
            });
        },

        loadEp: async (comicId, epId) => {
            const hid = String(epId || "").trim();
            const dashIdx = hid.indexOf("-");
            if (!hid || dashIdx <= 0) {
                throw new Error("无效的章节 ID: " + hid);
            }
            const b64Part = hid.slice(0, dashIdx);
            const suffix = hid.slice(dashIdx + 1);
            const decodedIds = this.b64UrlDecode(b64Part);
            const innerDash = decodedIds.indexOf("-");
            if (innerDash < 0) {
                throw new Error("章节标识解析失败: " + hid);
            }
            const apiHid = this.b64UrlEncode(decodedIds.slice(innerDash + 1)) + "-" + suffix;

            const data = await this.apiGet("/v2/chapter?hid=" + encodeURIComponent(apiHid), true);
            let paths;
            if (typeof data.images === "string") {
                paths = this.decodeChapterImages(data.images);
            } else if (Array.isArray(data.images)) {
                paths = data.images.slice();
            } else {
                throw new Error("章节未返回有效的图片数据");
            }

            if (paths.length > 0) {
                const dropIdx = this.decoyIndex(paths.length, data.order_id, data.sid);
                if (dropIdx !== null && dropIdx >= 0 && dropIdx < paths.length) {
                    paths.splice(dropIdx, 1);
                }
            }
            if (!paths.length) {
                throw new Error("该章节图片列表为空");
            }

            let linePref = "line2";
            try {
                const saved = this.loadSetting("line");
                if (saved === "line1" || saved === "line2") linePref = saved;
            } catch (e) {}

            const lineKey = Number(data.line) === 9 ? (linePref + "s") : linePref;
            const cdnBase = this.IMAGE_URLS[lineKey] || this.IMAGE_URLS.line2;

            const images = paths.map(p => {
                const s = String(p || "").trim();
                if (/^https?:\/\//i.test(s)) return s;
                return cdnBase + (s.startsWith("/") ? s : "/" + s);
            });
            return { images: images };
        },

        onImageLoad: (url, comicId, epId) => {
            const hdrs = {
                "User-Agent": this.UA,
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                "Referer": this.READER_HOST + "/",
                "Origin": this.READER_HOST,
            };
            return {
                headers: hdrs,
                onLoadFailed: () => {
                    const u = String(url || "");
                    let alt = "";
                    if (u.indexOf("hip-cf-1.s3imgs.top") !== -1) {
                        alt = u.replace("hip-cf-1.s3imgs.top", "hip-tx-1.s3imgs.top");
                    } else if (u.indexOf("hip-cf-s1.s3imgs.top") !== -1) {
                        alt = u.replace("hip-cf-s1.s3imgs.top", "hip-tx-s1.s3imgs.top");
                    } else if (u.indexOf("hip-tx-1.s3imgs.top") !== -1) {
                        alt = u.replace("hip-tx-1.s3imgs.top", "hip-cf-1.s3imgs.top");
                    } else if (u.indexOf("hip-tx-s1.s3imgs.top") !== -1) {
                        alt = u.replace("hip-tx-s1.s3imgs.top", "hip-cf-s1.s3imgs.top");
                    }
                    return alt ? { url: alt, headers: hdrs } : null;
                },
            };
        },

        onThumbnailLoad: (url) => ({
            headers: {
                "User-Agent": this.UA,
                "Referer": this.WEB_HOST + "/",
            },
        }),

        link: {
            domains: ["m.hipmh.com", "reader.hipmh.top"],
            linkToId: (url) => {
                const s = String(url || "");
                const m = s.match(/\/works\/([^/?#]+)/i);
                if (m) return m[1].split("-")[0];
                return null;
            },
        },
    };
}
