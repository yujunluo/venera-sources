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

class Manwame extends ComicSource {
    name = "漫蛙漫画(manwame)";

    key = "manwame";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "18+", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/manwame.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://manwame.com";

    PARAMS_KEY = "5V&RoR%Jf@pJPydF";

    headers(referer, ajax) {
        const h = {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,zh-TW;q=0.8",
            "Referer": referer || (this.baseUrl + "/")
        };
        if (ajax) h["X-Requested-With"] = "XMLHttpRequest";
        return h;
    }

    unescapeHtml(str) {
        return String(str || "")
            .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)))
            .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
            .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#039;/g, "'")
            .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
    }

    cleanText(s) {
        return this.unescapeHtml(String(s || "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
    }

    absUrl(u) {
        const s = String(u || "").trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.indexOf("//") === 0) return "https:" + s;
        if (s.indexOf("/") === 0) return this.baseUrl + s;
        return this.baseUrl + "/" + s;
    }

    async getHtml(url, referer, ajax) {
        const res = await Network.get(url, this.headers(referer, ajax));
        if (res.status !== 200) throw __wbHttpErr(res);
        return res.body || "";
    }

    async getJson(url, referer) {
        const body = await this.getHtml(url, referer, true);
        try {
            return JSON.parse(body);
        } catch (e) {
            throw new Error("漫蛙：接口返回不是有效 JSON");
        }
    }

    async loadListing(path, page) {
        const url = this.baseUrl + path + (path.indexOf("?") >= 0 ? "&" : "?") + "format=json&page=" + page;
        const j = await this.getJson(url);
        const rows = Array.isArray(j.rows) ? j.rows : [];
        const comics = [];
        for (const r of rows) {
            if (!r || !r.url) continue;
            const title = this.cleanText(r.name || "");
            if (!title) continue;
            comics.push(new Comic({
                id: r.url,
                title: title,
                cover: this.absUrl(r.image || "")
            }));
        }
        const hasMore = j.has_more === true || !!j.next_page_url;
        return { comics: comics, maxPage: hasMore ? page + 1 : page };
    }

    explore = [
        {
            title: "最新分类",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                return await this.loadListing("/category", p);
            }
        },
        {
            title: "恋爱",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                return await this.loadListing("/category/theme/lianai", p);
            }
        }
    ];

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Math.max(1, Number(page) || 1);
            return await this.loadListing("/search?q=" + encodeURIComponent(kw), p);
        }
    };

    decryptChapterParams(literal) {
        let b64 = String(literal || "");
        try {
            b64 = JSON.parse('"' + b64.replace(/"/g, '\\"') + '"');
        } catch (e) {
            b64 = b64.replace(/\\\//g, "/");
        }
        const rawBuf = Convert.decodeBase64(b64.replace(/\s+/g, ""));
        const rawBytes = new Uint8Array(rawBuf);
        if (rawBytes.length <= 16 || (rawBytes.length - 16) % 16 !== 0) {
            throw new Error("漫蛙：章节加密参数长度异常");
        }
        const iv = rawBuf.slice(0, 16);
        const cipher = rawBuf.slice(16);
        const key = Convert.encodeUtf8(this.PARAMS_KEY);
        const decBuf = Convert.decryptAesCbc(cipher, key, iv);
        const decBytes = new Uint8Array(decBuf);
        let end = decBytes.length;
        if (end > 0) {
            const pad = decBytes[end - 1];
            if (pad >= 1 && pad <= 16 && pad <= end) {
                let ok = true;
                for (let i = end - pad; i < end; i++) {
                    if (decBytes[i] !== pad) { ok = false; break; }
                }
                if (ok) end -= pad;
            }
        }
        const jsonStr = Convert.decodeUtf8(decBuf.slice(0, end));
        try {
            return JSON.parse(jsonStr);
        } catch (e) {
            throw new Error("漫蛙：章节数据解密失败");
        }
    }

    comic = {
        loadInfo: async (id) => {
            let path = String(id || "").trim();
            if (/^https?:\/\//i.test(path)) {
                const m = path.match(/^https?:\/\/[^\/]+(\/.*)$/);
                path = m ? m[1] : "";
            }
            const bm = path.match(/\/book\/([^\/?#]+)/);
            if (!bm) throw new Error("漫蛙：无效的漫画地址");
            path = "/book/" + bm[1];
            const url = this.absUrl(path);
            const html = await this.getHtml(url);
            const titleM = html.match(/<section class="comic-profile">[\s\S]{0,800}?<h1[^>]*>([\s\S]*?)<\/h1>/) || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
            const title = titleM ? this.cleanText(titleM[1]) : "";
            if (!title) throw new Error("漫蛙：未能解析到漫画标题");
            const covM = html.match(/<div class="profile-cover">[\s\S]{0,200}?<img[^>]+src="([^"]+)"/);
            const cover = covM ? this.absUrl(covM[1]) : "";
            if (!cover) throw new Error("漫蛙：未能解析到封面图");

            const profM = html.match(/<section class="comic-profile">([\s\S]*?)<\/section>/);
            const prof = profM ? profM[1] : html;
            const info = {};
            const pRe = /<p[^>]*>([\s\S]*?)<\/p>/g;
            let m;
            while ((m = pRe.exec(prof)) !== null) {
                const t = this.cleanText(m[1]);
                const i = t.indexOf("：");
                if (i > 0) info[t.slice(0, i).trim()] = t.slice(i + 1).trim();
            }
            const tags = {};
            if (info["作者"] && info["作者"] !== "未知") tags["作者"] = [info["作者"]];
            if (info["地区"]) tags["地区"] = [info["地区"]];
            const genreList = [];
            const gRe = /<div class="tag-strip">([\s\S]*?)<\/div>/;
            const gSeg = (html.match(gRe) || ["", ""])[1];
            const aRe = /<a[^>]*>([\s\S]*?)<\/a>/g;
            while ((m = aRe.exec(gSeg)) !== null) {
                const t = this.cleanText(m[1]);
                if (t && genreList.indexOf(t) === -1) genreList.push(t);
            }
            if (genreList.length > 0) tags["标签"] = genreList;

            let status = "";
            if (info["状态"] === "连载中") status = "连载中";
            else if (info["状态"] === "已完结") status = "已完结";
            else if (info["状态"] === "已下架") status = "已下架";

            const descM = html.match(/<div class="intro-text">([\s\S]*?)<\/div>/);
            const desc = descM ? this.cleanText(descM[1]) : "";

            const chapters = new Map();
            const cStart = html.indexOf("data-chapter-list");
            const cEnd = html.indexOf("</div>", cStart);
            const cSeg = cStart >= 0 ? html.slice(cStart, cEnd > cStart ? cEnd : undefined) : "";
            const cRe = /<a[^>]+href="(\/book\/[^"]+\/\d+\.html)"[^>]*>([\s\S]*?)<\/a>/g;
            const raw = [];
            while ((m = cRe.exec(cSeg)) !== null) {
                const name = this.cleanText(m[2]);
                if (!name) continue;
                raw.push([m[1], name]);
            }
            for (let i = raw.length - 1; i >= 0; i--) {
                if (chapters.has(raw[i][0])) continue;
                chapters.set(raw[i][0], raw[i][1]);
            }
            if (chapters.size === 0) throw new Error("漫蛙：未能解析到章节列表");

            const parts = [];
            if (status) parts.push("状态: " + status);
            if (info["更新"]) parts.push("更新: " + info["更新"]);
            if (desc) parts.push(desc);
            return new ComicDetails({
                title: title,
                cover: cover,
                description: parts.join("\n"),
                tags: tags,
                chapters: chapters,
                url: url
            });
        },

        loadEp: async (comicId, epId) => {
            let path = String(epId || "");
            if (/^https?:\/\//i.test(path)) {
                const m = path.match(/^https?:\/\/[^\/]+(\/.*)$/);
                path = m ? m[1] : "";
            }
            if (path.indexOf("/") !== 0) path = "/" + path;
            const url = this.absUrl(path);
            const html = await this.getHtml(url, this.baseUrl + "/");
            const pm = html.match(/params\s*=\s*'([^']+)'/);
            if (!pm) throw new Error("漫蛙：未找到章节图片加密参数");
            const data = this.decryptChapterParams(pm[1]);
            const list = data && (data.chapter_images || data.images);
            if (!Array.isArray(list) || list.length === 0) throw new Error("漫蛙：未能解析到章节图片");
            const images = [];
            const seen = {};
            for (const item of list) {
                const u = this.absUrl(String(item || ""));
                if (!u || !/^https?:\/\//i.test(u) || seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
            if (images.length === 0) throw new Error("漫蛙：未能解析到章节图片");
            return { images: images };
        },

        onImageLoad: (url) => {
            return {
                url: url,
                headers: {
                    "User-Agent": this.UA,
                    "Referer": this.baseUrl + "/"
                }
            };
        },

        onThumbnailLoad: (url) => {
            return {
                url: url,
                headers: {
                    "User-Agent": this.UA,
                    "Referer": this.baseUrl + "/"
                }
            };
        },

        link: {
            domains: ["manwame.com", "www.manwame.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/manwame\.com(\/book\/[^\/?#]+)/i);
                return m ? m[1] : null;
            }
        }
    };
}
