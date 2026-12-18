/**
 * CosplayRule34 (cosplayrule34.com) Venera 漫画源
 * 版本: 1.0.0
 * 协议: HTML 图集列表/分类/搜索解析 + 详情页 album/owner 参数 + load-more-photos 接口取全部原图（按序号排序）
 */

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
        return "目标图集在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁或当前代理 IP 被源站临时限流（HTTP 429）：请切换代理节点 IP 或稍后再试" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），并非软件问题，请稍后重试或切换分流" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到源站服务器，请检查网络或代理设置" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试或切换分流" + suffix;
}

class CosplayRule34 extends ComicSource {
    name = "CosplayRule34";

    key = "cosplayrule34";

    version = "1.0.0";

    minAppVersion = "1.4.0";

    tags = ["A级", "18+", "写真", "多语"];

    url = "https://yujunluo.github.io/venera-sources/cosplayrule34.js";

    baseUrl = "https://cosplayrule34.com";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Referer": referer || (this.baseUrl + "/")
        };
    }

    jsonHeaders(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "application/json, text/plain, */*",
            "Content-Type": "application/json",
            "Origin": this.baseUrl,
            "Referer": referer || (this.baseUrl + "/")
        };
    }

    imageHeaders() {
        return {
            "User-Agent": this.UA,
            "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            "Referer": this.baseUrl + "/"
        };
    }

    unescapeHtml(str) {
        return String(str || "")
            .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
            .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
            .replace(/&quot;/g, '"')
            .replace(/&apos;/g, "'")
            .replace(/&#039;/g, "'")
            .replace(/&nbsp;/g, " ")
            .replace(/&lt;/g, "<")
            .replace(/&gt;/g, ">")
            .replace(/&amp;/g, "&");
    }

    clean(str) {
        return this.unescapeHtml(String(str || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    }

    async getHtml(url, referer) {
        let res = await Network.get(url, this.headers(referer));
        if (res.status === 403 || res.status === 503) {
            res = await Network.get(url, this.headers(referer));
        }
        if (res.status !== 200) throw __wbHttpErr(res);
        return res.body || "";
    }

    parseCards(html) {
        const comics = [];
        const seen = {};
        const re = /<div\s+onclick="location\.href='\/post\/(\d+)';"\s+class="grid-item p-0 m-0"[\s\S]{0,700}?background-image:\s*url\(([^)]+)\)[\s\S]{0,1200}?<a\s+href="\/post\/\d+"[^>]*>([^<]+)<\/a>/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            const id = String(m[1] || "").trim();
            if (!id || seen[id]) continue;
            let cover = String(m[2] || "").trim().replace(/^['"]|['"]$/g, "");
            if (cover.indexOf("//") === 0) cover = "https:" + cover;
            const title = this.clean(m[3]) || ("CosplayRule34 #" + id);
            seen[id] = true;
            comics.push(new Comic({ id: id, title: title, cover: cover }));
        }
        return comics;
    }

    hasNext(html) {
        return /class="d-none next"/i.test(html);
    }

    pageUrl(path, page) {
        const p = Math.max(1, Number(page) || 1);
        if (p <= 1) return this.baseUrl + path;
        return this.baseUrl + path + (path.indexOf("?") >= 0 ? "&" : "?") + "page=" + p;
    }

    async fetchList(page) {
        const p = Math.max(1, Number(page) || 1);
        const html = await this.getHtml(this.pageUrl("/", p));
        const comics = this.parseCards(html);
        return { comics: comics, maxPage: this.hasNext(html) ? p + 1 : p };
    }

    async fetchCategory(slug, page) {
        const p = Math.max(1, Number(page) || 1);
        const s = String(slug || "").trim();
        if (!s || s === "all") return await this.fetchList(p);
        const html = await this.getHtml(this.pageUrl("/category/" + encodeURIComponent(s), p));
        const comics = this.parseCards(html);
        return { comics: comics, maxPage: this.hasNext(html) ? p + 1 : p };
    }

    explore = [
        {
            title: "最新图集",
            type: "multiPageComicList",
            load: async (page) => await this.fetchList(page)
        }
    ];

    category = {
        title: "CosplayRule34",
        parts: [
            {
                name: "写真分类",
                type: "fixed",
                categories: [
                    "全部", "Cosplay", "Asian", "Thots", "TikTok", "Art",
                    "Celebs", "Erotic", "Tattoo", "Fitness", "Amateur", "Dark"
                ],
                itemType: "category",
                categoryParams: [
                    "all", "cosplay", "asian", "thots", "tiktok", "art",
                    "celebs", "erotic", "tattoo", "fitness", "amateur", "dark"
                ]
            }
        ],
        enableRankingPage: false
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            return await this.fetchCategory(param || "all", page);
        }
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            const p = Math.max(1, Number(page) || 1);
            if (!kw) return { comics: [], maxPage: 1 };
            const path = "/search/" + encodeURIComponent(kw) + (p > 1 ? "/page/" + p : "");
            const html = await this.getHtml(this.baseUrl + path);
            const comics = this.parseCards(html);
            return { comics: comics, maxPage: this.hasNext(html) ? p + 1 : p };
        }
    };

    parseMeta(html) {
        const pick = (re) => {
            const m = html.match(re);
            return m ? String(m[1] || "").trim() : "";
        };
        let title = pick(/\bconst\s+title\s*=\s*"([^"]*)"/);
        if (!title) title = pick(/<meta property="og:title" content="([^"]*)"/);
        if (!title) {
            const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
            if (h1) title = this.clean(h1[1]);
        }
        const albumId = pick(/\bconst\s+albumId\s*=\s*"([^"]+)"/);
        const ownerId = pick(/\bconst\s+ownerId\s*=\s*"([^"]+)"/);
        const totalPhotos = parseInt(pick(/\bconst\s+totalPhotos\s*=\s*(\d+)/), 10) || 0;
        let cover = pick(/<meta property="og:image" content="([^"]*)"/);
        if (!cover) {
            const im = html.match(/https:\/\/cosplayrule34\.com\/images\/a\/1280\/[^"'\s)]+/);
            if (im) cover = im[0];
        }
        const models = [];
        const chars = [];
        const mre = /href="\/model\/([^"]+)"[^>]*>\s*<span[^>]*>([^<]+)<\/span>/g;
        let m;
        while ((m = mre.exec(html)) !== null) {
            const v = this.clean(m[2]) || decodeURIComponent(m[1]).replace(/-/g, " ");
            if (v && models.indexOf(v) === -1) models.push(v);
        }
        const cre = /href="\/cosplay\/([^"]+)"[^>]*>\s*<span[^>]*>([^<]+)<\/span>/g;
        while ((m = cre.exec(html)) !== null) {
            const v = this.clean(m[2]) || decodeURIComponent(m[1]).replace(/-/g, " ");
            if (v && chars.indexOf(v) === -1) chars.push(v);
        }
        return {
            title: this.clean(title) || "CosplayRule34",
            albumId: albumId,
            ownerId: ownerId || "0",
            totalPhotos: totalPhotos,
            cover: cover,
            models: models,
            chars: chars
        };
    }

    extractPhotoUrl(html) {
        const a = String(html || "").match(/<a[^>]+href="(https:\/\/cosplayrule34\.com\/images\/a\/\d+\/[^"]+)"/);
        if (a) return a[1];
        const img = String(html || "").match(/<img[^>]+src="(https:\/\/cosplayrule34\.com\/images\/a\/\d+\/[^"]+)"/);
        if (img) return img[1].replace("/a/604/", "/a/1280/");
        return "";
    }

    photoIndex(url) {
        const m = String(url || "").match(/\/(\d+)\.(?:webp|jpe?g|png|gif)$/i);
        return m ? parseInt(m[1], 10) : 0;
    }

    async fetchAllPhotos(meta, detailUrl) {
        const all = [];
        const seen = {};
        const limit = 100;
        let offset = 0;
        let guard = 0;
        const total = meta.totalPhotos > 0 ? meta.totalPhotos : 9999;
        while (all.length < total && guard < 20) {
            guard++;
            const payload = JSON.stringify({
                album_id: meta.albumId,
                owner_id: meta.ownerId,
                download: 1,
                download_id: 0,
                offset: offset,
                limit: limit,
                title: meta.title,
                counter: 3
            });
            const res = await Network.post(this.baseUrl + "/cms/load-more-photos.php", this.jsonHeaders(detailUrl), payload);
            if (res.status !== 200) throw __wbHttpErr(res);
            let data;
            try {
                data = JSON.parse(res.body || "{}");
            } catch (e) {
                throw new Error("CosplayRule34：图片接口返回格式异常");
            }
            const photos = Array.isArray(data.photos) ? data.photos : [];
            if (photos.length === 0) break;
            for (const ph of photos) {
                const u = this.extractPhotoUrl(ph && ph.html);
                if (!u || seen[u]) continue;
                seen[u] = true;
                all.push(u);
            }
            if (photos.length < limit) break;
            offset += photos.length;
        }
        all.sort((a, b) => this.photoIndex(a) - this.photoIndex(b));
        return all;
    }

    comic = {
        loadInfo: async (id) => {
            const cid = String(id || "").trim().replace(/\D+/g, "");
            if (!cid) throw new Error("CosplayRule34：无效的图集 ID");
            const url = this.baseUrl + "/post/" + cid;
            const html = await this.getHtml(url);
            const meta = this.parseMeta(html);
            if (!meta.albumId) throw new Error("CosplayRule34：未能解析图集编号");
            const chapters = new Map();
            chapters.set(cid, "全一话" + (meta.totalPhotos > 0 ? " (" + meta.totalPhotos + "P)" : ""));
            const tagMap = {};
            if (meta.models.length > 0) tagMap["模特"] = meta.models;
            if (meta.chars.length > 0) tagMap["角色"] = meta.chars;
            const parts = [];
            if (meta.totalPhotos > 0) parts.push("共 " + meta.totalPhotos + " 张");
            if (meta.models.length > 0) parts.push("模特：" + meta.models.join(" / "));
            if (meta.chars.length > 0) parts.push("角色：" + meta.chars.join(" / "));
            return new ComicDetails({
                title: meta.title,
                cover: meta.cover,
                description: parts.join(" · "),
                tags: tagMap,
                chapters: chapters,
                url: url
            });
        },

        loadEp: async (comicId, epId) => {
            const cid = String(comicId || "").trim().replace(/\D+/g, "");
            if (!cid) throw new Error("CosplayRule34：无效的图集 ID");
            const url = this.baseUrl + "/post/" + cid;
            const html = await this.getHtml(url);
            const meta = this.parseMeta(html);
            if (!meta.albumId) throw new Error("CosplayRule34：未能解析图集编号");
            const images = await this.fetchAllPhotos(meta, url);
            if (images.length === 0) {
                const fallback = [];
                const re = /https:\/\/cosplayrule34\.com\/images\/a\/\d+\/[^"'\s)]+/g;
                let m;
                while ((m = re.exec(html)) !== null) {
                    if (fallback.indexOf(m[0]) === -1) fallback.push(m[0]);
                }
                if (fallback.length > 0) return { images: fallback };
                throw new Error("CosplayRule34：未能解析到图集图片");
            }
            return { images: images };
        },

        onImageLoad: (url) => {
            return { url: url, headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Referer": "https://cosplayrule34.com/" } };
        },

        onThumbnailLoad: (url) => {
            return { url: url, headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36", "Referer": "https://cosplayrule34.com/" } };
        },

        link: {
            domains: ["cosplayrule34.com", "www.cosplayrule34.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/cosplayrule34\.com\/post\/(\d+)/i);
                return m ? m[1] : null;
            }
        }
    };
}
