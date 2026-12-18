/**
 * 俊美图 (meijuntu.com) Venera 漫画源
 * 版本: 1.0.0
 * 协议: HTML 列表/搜索/分类解析 + 相册逐页直取原图（图床无防盗链）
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

class ComicDays extends ComicSource {
    name = "コミックDAYS";

    key = "comicdays";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "日漫", "日文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/comicdays.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://comic-days.com";

    FRAG_ITEM = "fragment SeriesListItem on Series { databaseId title thumbnailUri likeCount firstEpisode { permalink } firstVolume { permalink } latestEpisode { publishedAt } latestVolume { thumbnailUri } }";

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ja,en;q=0.8",
            "Referer": referer || (this.baseUrl + "/")
        };
    }

    xhrHeaders(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "application/json",
            "X-Requested-With": "XMLHttpRequest",
            "Referer": referer || (this.baseUrl + "/")
        };
    }

    gqlHeaders() {
        return {
            "User-Agent": this.UA,
            "Content-Type": "application/json",
            "Accept": "application/json",
            "X-Requested-With": "XMLHttpRequest",
            "Referer": this.baseUrl + "/"
        };
    }

    b64(str) {
        const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
        const s = String(str || "");
        let out = "";
        for (let i = 0; i < s.length; i += 3) {
            const c1 = s.charCodeAt(i) & 0xff;
            const c2 = i + 1 < s.length ? (s.charCodeAt(i + 1) & 0xff) : 0;
            const c3 = i + 2 < s.length ? (s.charCodeAt(i + 2) & 0xff) : 0;
            out += chars.charAt(c1 >> 2);
            out += chars.charAt(((c1 & 3) << 4) | (c2 >> 4));
            out += i + 1 < s.length ? chars.charAt(((c2 & 15) << 2) | (c3 >> 6)) : "=";
            out += i + 2 < s.length ? chars.charAt(c3 & 63) : "=";
        }
        return out;
    }

    async gql(query, variables) {
        const res = await Network.post(this.baseUrl + "/graphql", this.gqlHeaders(), JSON.stringify({ query: query, variables: variables || {} }));
        if (res.status !== 200) throw __wbHttpErr(res);
        let j;
        try {
            j = JSON.parse(res.body || "");
        } catch (e) {
            throw new Error("コミックDAYS：GraphQL 返回异常");
        }
        if (j.errors && j.errors.length > 0) {
            throw new Error("コミックDAYS：" + (j.errors[0].message || "GraphQL 错误"));
        }
        return j.data || {};
    }

    async getHtml(url, referer) {
        const res = await Network.get(url, this.headers(referer));
        if (res.status !== 200) throw __wbHttpErr(res);
        return res.body || "";
    }

    toComic(n) {
        if (!n || !n.databaseId) return null;
        let cover = n.thumbnailUri || (n.latestVolume && n.latestVolume.thumbnailUri) || "";
        return new Comic({ id: n.databaseId, title: n.title || "", cover: cover });
    }

    async fetchSeriesList(ids) {
        const variables = {};
        const defs = [];
        const nodes = [];
        for (let i = 0; i < ids.length; i++) {
            const nodeId = ids[i].indexOf(":") >= 0 ? ids[i] : ("SerialGroup:" + ids[i]);
            variables["id" + i] = this.b64(nodeId);
            defs.push("$id" + i + ": ID!");
            nodes.push("id" + i + ": node(id: $id" + i + ") { ...SeriesList }");
        }
        const fragList = "fragment SeriesList on Node { ... on SerialGroup { series { edges { node { ...SeriesListItem } } } } ... on Genre { series { edges { node { ...SeriesListItem } } } } }";
        const q = "query(" + defs.join(", ") + ") { " + nodes.join(" ") + " }\n" + fragList + "\n" + this.FRAG_ITEM;
        const data = await this.gql(q, variables);
        const out = [];
        const seen = {};
        const keys = Object.keys(data);
        for (const k of keys) {
            const node = data[k];
            if (!node || !node.series || !node.series.edges) continue;
            for (const edge of node.series.edges) {
                const n = edge && edge.node;
                if (!n) continue;
                if (seen[n.databaseId]) continue;
                seen[n.databaseId] = true;
                out.push(n);
            }
        }
        return out;
    }

    makeTab(cacheKey, title, ids) {
        return {
            title: title,
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                if (!this._cache) this._cache = {};
                if (!this._cache[cacheKey]) {
                    this._cache[cacheKey] = await this.fetchSeriesList(ids);
                }
                const arr = this._cache[cacheKey];
                const size = 30;
                const start = (p - 1) * size;
                const slice = arr.slice(start, start + size);
                const comics = [];
                for (const it of slice) {
                    const c = this.toComic(it);
                    if (c) comics.push(c);
                }
                return { comics: comics, maxPage: Math.max(1, Math.ceil(arr.length / size)) };
            }
        };
    }

    explore = [
        this.makeTab("all", "連載作品一覧", ["13932016480029138639", "13932016480029138640", "13932016480029138641", "13932016480029138642", "13932016480029138643", "13932016480029138644", "13932016480029138645", "13932016480029255192"]),
        this.makeTab("renai", "恋愛", ["Genre:3269754496379892700"]),
        this.makeTab("lovecome", "ラブコメ", ["Genre:3269754496379892701"]),
        this.makeTab("isekai", "異世界・転生", ["Genre:3269754496379892712"])
    ];

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const q = "query Search($keyword: String!) { searchSeries(keyword: $keyword) { edges { node { ...SeriesListItem } } } }\n" + this.FRAG_ITEM;
            const data = await this.gql(q, { keyword: kw });
            const edges = (data.searchSeries && data.searchSeries.edges) || [];
            const comics = [];
            const seen = {};
            for (const e of edges) {
                const n = e && e.node;
                if (!n || seen[n.databaseId]) continue;
                if (!n.firstEpisode && !n.firstVolume) continue;
                seen[n.databaseId] = true;
                const c = this.toComic(n);
                if (c) comics.push(c);
            }
            return { comics: comics, maxPage: 1 };
        }
    };

    comic = {
        loadInfo: async (id) => {
            let raw = String(id || "").trim();
            let sid = raw;
            if (raw.indexOf("/") >= 0 || raw.indexOf("episode") >= 0 || raw.indexOf("volume") >= 0) {
                let url = raw;
                if (raw.indexOf("http") !== 0) {
                    url = this.baseUrl + (raw.indexOf("/") === 0 ? "" : "/") + raw;
                }
                const html = await this.getHtml(url);
                const sm = html.match(/data-giga_series=["']([^"']+)["']/);
                if (!sm) throw new Error("コミックDAYS：未能解析系列 ID");
                sid = sm[1];
            }
            if (!/^\d+$/.test(sid)) {
                const sm = raw.match(/(?:series|episode|volume)\/(\d+)/);
                if (sm) sid = sm[1];
            }
            const q = "query Series($id: String!) { series(databaseId: $id) { databaseId title author { name } description thumbnailUri episodes: readableProducts(types: [EPISODE], first: 0) { totalCount } volumes: readableProducts(types: [VOLUME], first: 0) { totalCount } } }";
            const data = await this.gql(q, { id: sid });
            const s = data.series;
            if (!s) throw new Error("コミックDAYS：作品不存在或已下架");

            let cover = s.thumbnailUri || "";
            if (!cover) {
                const sm = raw.match(/series-thumbnail%2F(\d+)-([0-9a-f]+)/);
                if (sm) cover = "";
            }

            const total = (s.episodes && s.episodes.totalCount) || 0;
            const items = [];
            let offset = 0;
            for (let guard = 0; guard < 60; guard++) {
                const url = this.baseUrl + "/api/viewer/pagination_readable_products?type=episode&aggregate_id=" + sid + "&sort_order=desc&offset=" + offset;
                const res = await Network.get(url, this.xhrHeaders(this.baseUrl + "/"));
                if (res.status !== 200) break;
                let arr;
                try {
                    arr = JSON.parse(res.body || "[]");
                } catch (e) {
                    break;
                }
                if (!arr || arr.length === 0) break;
                for (const it of arr) items.push(it);
                offset += arr.length;
                if (total > 0 && offset >= total) break;
            }

            const chapters = new Map();
            const freeChapters = new Map();
            for (const it of items) {
                if (!it || !it.readable_product_id) continue;
                const pi = it.purchase_info || {};
                if (pi.unavailable) continue;
                let epPath = it.viewer_uri || (this.baseUrl + "/episode/" + it.readable_product_id);
                if (epPath.indexOf("http") !== 0) {
                    epPath = this.baseUrl + (epPath.indexOf("/") === 0 ? "" : "/") + epPath;
                }
                const path = epPath.replace(/^https?:\/\/[^\/]+/, "");
                let name = it.title || ("第" + (it.number || "") + "話");
                if (!pi.can_read) name = "🔒 " + name;
                if (!chapters.has(path)) chapters.set(path, name);
                if (pi.can_read && !freeChapters.has(path)) freeChapters.set(path, it.title || name);
            }
            let useChapters = chapters;
            if (freeChapters.size > 0) useChapters = freeChapters;
            if (useChapters.size === 0) throw new Error("コミックDAYS：未能解析到章节列表");

            const tagMap = {};
            if (s.author && s.author.name) tagMap["作者"] = [s.author.name];
            const desc = s.description || "";

            return new ComicDetails({
                title: s.title || "",
                cover: cover,
                description: desc,
                tags: tagMap,
                chapters: useChapters,
                url: "/episode/" + ((items[0] && items[0].readable_product_id) || "")
            });
        },

        loadEp: async (comicId, epId) => {
            let url = String(epId || "").trim();
            if (url.indexOf("http") !== 0) {
                url = this.baseUrl + (url.indexOf("/") === 0 ? "" : "/") + url;
            }
            const html = await this.getHtml(url);
            const m = html.match(/id=['"]episode-json['"][^>]*data-value=['"]([\s\S]*?)['"]\s*>/);
            if (!m) throw new Error("コミックDAYS：未能解析章节数据");
            const dataStr = String(m[1])
                .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&#x27;/gi, "'")
                .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
            let d;
            try {
                d = JSON.parse(dataStr);
            } catch (e) {
                throw new Error("コミックDAYS：章节 JSON 解析失败");
            }
            const ps = d && d.readableProduct && d.readableProduct.pageStructure;
            if (!ps || !ps.pages) throw new Error("コミックDAYS：章节无图片数据");
            const scramble = ps.choJuGiga === "baku";
            let images = [];
            for (const p of ps.pages) {
                if (!p || !p.src) continue;
                if (p.type && p.type !== "main") continue;
                let u = p.src;
                if (u.indexOf("//") === 0) u = "https:" + u;
                if (scramble) u = u + "#gvscramble";
                images.push(u);
            }
            if (images.length === 0) {
                for (const p of ps.pages) {
                    if (!p || !p.src) continue;
                    images.push(scramble ? (p.src + "#gvscramble") : p.src);
                }
            }
            if (images.length === 0) throw new Error("コミックDAYS：未能解析到章节图片");
            return { images: images };
        },

        onImageLoad: (url) => {
            const raw = String(url || "");
            const idx = raw.indexOf("#gvscramble");
            let target = idx >= 0 ? raw.slice(0, idx) : raw;
            let modifyImage = null;
            if (idx >= 0) {
                modifyImage = `
                    function modifyImage(image) {
                        const D = 4, M = 8;
                        const w = image.width, h = image.height;
                        const bw = Math.floor(w / (D * M)) * M;
                        const bh = Math.floor(h / (D * M)) * M;
                        if (bw <= 0 || bh <= 0) return image;
                        const out = Image.empty(w, h);
                        out.fillImageRangeAt(0, 0, image, 0, 0, w, h);
                        for (let e = 0; e < D * D; e++) {
                            const dst = (e % D) * D + Math.floor(e / D);
                            const sx = (e % D) * bw;
                            const sy = Math.floor(e / D) * bh;
                            const dx = (dst % D) * bw;
                            const dy = Math.floor(dst / D) * bh;
                            out.fillImageRangeAt(dx, dy, image, sx, sy, bw, bh);
                        }
                        return out;
                    }
                `;
            }
            return {
                url: target,
                headers: {
                    "User-Agent": this.UA,
                    "Referer": this.baseUrl + "/"
                },
                modifyImage: modifyImage
            };
        },

        onThumbnailLoad: (url) => ({
            url: url,
            headers: {
                "User-Agent": this.UA,
                "Referer": this.baseUrl + "/"
            }
        }),

        link: {
            domains: ["comic-days.com", "www.comic-days.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/comic-days\.com\/((?:episode|volume)\/\d+)/i);
                if (m) return "/" + m[1];
                const m2 = String(url || "").match(/comic-days\.com\/series\/(\d+)/i);
                return m2 ? m2[1] : null;
            }
        }
    };
}
