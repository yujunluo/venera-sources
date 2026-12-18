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

class Rouman5 extends ComicSource {
    name = "肉漫屋";

    key = "rouman5";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["B级", "18+", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/rouman5.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://rouman5.com";

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,zh-TW;q=0.8",
            "Referer": referer || (this.baseUrl + "/")
        };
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

    async getHtml(url, referer) {
        const res = await Network.get(url, this.headers(referer));
        if (res.status !== 200) throw __wbHttpErr(res);
        return res.body || "";
    }

    parseCards(html) {
        const comics = [];
        const seen = {};
        const src = String(html || "");
        const re = /<a[^>]+class="site-comic"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
        let m;
        while ((m = re.exec(src)) !== null) {
            const href = m[1];
            if (!/\/books\/[a-zA-Z0-9]+/.test(href)) continue;
            if (seen[href]) continue;
            const body = m[2];
            const tM = body.match(/<h3[^>]*>([\s\S]*?)<\/h3>/) || body.match(/<h3[^>]+title="([^"]+)"/) || body.match(/<img[^>]+alt="([^"]+)"/);
            if (!tM) continue;
            const title = this.cleanText(tM[1]);
            if (!title) continue;
            const imgM = body.match(/<img[^>]+src="([^"]+)"/);
            if (!imgM) continue;
            const cover = this.absUrl(imgM[1]);
            if (!cover) continue;
            seen[href] = true;
            comics.push(new Comic({ id: href, title: title, cover: cover }));
        }
        return comics;
    }

    maxPageFrom(html, page) {
        let max = page || 1;
        const re = /[?&]page=(\d+)/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            const n = parseInt(m[1], 10) + 1;
            if (!isNaN(n) && n > max) max = n;
        }
        return max;
    }

    parsePageNumber(html) {
        const m = String(html || "").match(/class="site-pagination-mobile"[^>]*>[\s\S]{0,100}?(\d+)\s*\/\s*(\d+)/);
        if (m) return { cur: parseInt(m[1], 10), total: parseInt(m[2], 10) };
        return null;
    }

    async loadBooks(page) {
        const p = Math.max(1, Number(page) || 1);
        const html = await this.getHtml(this.baseUrl + "/books?page=" + (p - 1));
        let maxPage = this.maxPageFrom(html, p);
        const pn = this.parsePageNumber(html);
        if (pn && pn.total > maxPage) maxPage = pn.total;
        return { comics: this.parseCards(html), maxPage: maxPage };
    }

    explore = [
        {
            title: "全部漫画",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.loadBooks(page);
            }
        },
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                if (p > 1) return { comics: [], maxPage: 1 };
                const html = await this.getHtml(this.baseUrl + "/home");
                let comics = this.parseCards(html);
                if (comics.length === 0) {
                    return { comics: [], maxPage: 1 };
                }
                if (comics.length > 30) comics = comics.slice(0, 30);
                return { comics: comics, maxPage: 1 };
            }
        }
    ];

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Math.max(1, Number(page) || 1);
            const url = this.baseUrl + "/search?term=" + encodeURIComponent(kw) + "&page=" + (p - 1);
            const html = await this.getHtml(url);
            let maxPage = this.maxPageFrom(html, p);
            const pn = this.parsePageNumber(html);
            if (pn && pn.total > maxPage) maxPage = pn.total;
            return { comics: this.parseCards(html), maxPage: maxPage };
        }
    };

    comic = {
        loadInfo: async (id) => {
            let path = String(id || "").trim();
            if (/^https?:\/\//i.test(path)) {
                const m = path.match(/^https?:\/\/[^\/]+(\/.*)$/);
                path = m ? m[1] : "";
            }
            const bm = path.match(/\/books\/([a-zA-Z0-9]+)/);
            if (!bm) throw new Error("肉漫屋：无效的漫画地址");
            path = "/books/" + bm[1];
            const url = this.absUrl(path);
            const html = await this.getHtml(url);
            const h1 = html.match(/<div class="site-book-info">[\s\S]{0,1200}?<h1[^>]*>([\s\S]*?)<\/h1>/) || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
            const title = h1 ? this.cleanText(h1[1]) : "";
            if (!title) throw new Error("肉漫屋：未能解析到漫画标题");
            const covM = html.match(/<img[^>]+class="site-detail-cover"[^>]+src="([^"]+)"/) || html.match(/<img[^>]+src="([^"]+)"[^>]+class="site-detail-cover"/);
            const cover = covM ? this.absUrl(covM[1]) : "";
            if (!cover) throw new Error("肉漫屋：未能解析到封面图");

            const tags = {};
            const data = {};
            const dRe = /<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/g;
            let m;
            while ((m = dRe.exec(html)) !== null) {
                const k = this.cleanText(m[1]);
                const v = this.cleanText(m[2]);
                if (k) data[k] = v;
            }
            if (data["作者"]) tags["作者"] = [data["作者"]];
            if (data["地區"]) tags["地区"] = [data["地區"].replace(/\s+/g, "")];

            let status = "";
            if (data["狀態"]) {
                if (data["狀態"].indexOf("連載") !== -1) status = "連載中";
                else if (data["狀態"].indexOf("完結") !== -1) status = "已完結";
            }
            const aliasM = html.match(/<p class="site-book-alias">([\s\S]*?)<\/p>/);
            const alias = aliasM ? this.cleanText(aliasM[1]) : "";
            const synM = html.match(/<div class="site-book-synopsis[^"]*">([\s\S]*?)<\/div>/);
            const syn = synM ? this.cleanText(synM[1]) : "";

            const chapters = new Map();
            const cRe = /<a[^>]+href="(\/books\/[a-zA-Z0-9]+\/\d+)"[^>]*class="site-chapter-link[^"]*"[^>]*>([\s\S]*?)<\/a>/g;
            while ((m = cRe.exec(html)) !== null) {
                const href = m[1];
                const span = m[2].match(/<span[^>]*>([\s\S]*?)<\/span>/);
                let name = span ? this.cleanText(span[1]) : this.cleanText(m[2]);
                if (!name) continue;
                if (chapters.has(href)) continue;
                chapters.set(href, name);
            }
            if (chapters.size === 0) throw new Error("肉漫屋：未能解析到章节列表");

            const parts = [];
            if (status) parts.push("状态: " + status + (data["狀態"] ? "（" + data["狀態"] + "）" : ""));
            if (data["更新"]) parts.push("更新: " + data["更新"]);
            if (alias && alias !== title) parts.push("别名: " + alias);
            if (syn) parts.push(syn);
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
            const html = await this.getHtml(url);
            const marker = html.indexOf("imagePaths:");
            if (marker < 0) throw new Error("肉漫屋：未找到章节图片数据");
            const start = html.indexOf("=[", marker);
            const end = html.indexOf("]", start);
            if (start < 0 || end < 0) throw new Error("肉漫屋：章节图片数据格式异常");
            let arr;
            try {
                arr = JSON.parse(html.slice(start + 1, end + 1));
            } catch (e) {
                throw new Error("肉漫屋：章节图片数据解析失败");
            }
            const images = [];
            const seen = {};
            for (const item of arr) {
                const u = this.absUrl(String(item || ""));
                if (!u || !/^https?:\/\//i.test(u) || seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
            if (images.length === 0) throw new Error("肉漫屋：未能解析到章节图片");
            return { images: images };
        },

        onImageLoad: (url) => {
            const raw = String(url || "");
            let modifyImage = null;
            if (/\/sr:1\//.test(raw)) {
                let blocks = 5;
                try {
                    const pathPart = raw.split("?")[0].split("#")[0];
                    let last = pathPart.substring(pathPart.lastIndexOf("/") + 1);
                    if (last.indexOf(".") > 0) last = last.substring(0, last.lastIndexOf("."));
                    let b64 = last.replace(/-/g, "+").replace(/_/g, "/");
                    while (b64.length % 4 !== 0) b64 += "=";
                    const bytes = new Uint8Array(Convert.decodeBase64(b64));
                    const hash = new Uint8Array(Convert.md5(bytes.buffer));
                    if (hash.length > 0) blocks = (hash[hash.length - 1] % 10) + 5;
                } catch (e) {
                    blocks = 5;
                }
                modifyImage = `
                    function modifyImage(image) {
                        const blocks = ${blocks};
                        const w = image.width;
                        const h = image.height;
                        const out = Image.empty(w, h);
                        const bh = Math.floor(h / blocks);
                        let iy = bh * (blocks - 1);
                        let cy = 0;
                        for (let i = 0; i < blocks; i++) {
                            const hh = i === 0 ? h - iy : bh;
                            out.fillImageRangeAt(0, cy, image, 0, iy, w, hh);
                            iy -= bh;
                            cy += hh;
                        }
                        return out;
                    }
                `;
            }
            return {
                url: raw,
                headers: {
                    "User-Agent": this.UA,
                    "Referer": this.baseUrl + "/"
                },
                modifyImage: modifyImage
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
            domains: ["rouman5.com", "www.rouman5.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/rouman5\.com(\/books\/[a-zA-Z0-9]+)/i);
                return m ? m[1] : null;
            }
        }
    };
}
