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

class BoyLove extends ComicSource {
    name = "香香腐宅BoyLove";

    key = "boylove";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "18+", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/boylove.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://www.boylove.cc";

    imgBase = "https://img.boylove.cc";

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

    coverUrl(u) {
        const s = String(u || "").trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.indexOf("//") === 0) return "https:" + s;
        if (s.indexOf("/") === 0) return this.imgBase + s;
        return this.imgBase + "/" + s;
    }

    async getText(url, referer, ajax) {
        const res = await Network.get(url, this.headers(referer, ajax));
        if (res.status !== 200) throw __wbHttpErr(res);
        return res.body || "";
    }

    async getJson(url, referer) {
        const body = await this.getText(url, referer, true);
        try {
            return JSON.parse(body);
        } catch (e) {
            throw new Error("BoyLove：接口返回不是有效 JSON");
        }
    }

    toComic(item) {
        if (!item || !item.id) return null;
        const title = this.cleanText(item.title || "");
        if (!title) return null;
        let cover = "";
        if (item.image) cover = this.coverUrl(item.image);
        else if (item.thumb) cover = this.coverUrl(item.thumb);
        return new Comic({ id: String(item.id), title: title, cover: cover });
    }

    parseComicList(list) {
        const out = [];
        const seen = {};
        for (const it of list || []) {
            const c = this.toComic(it);
            if (!c || seen[c.id]) continue;
            seen[c.id] = true;
            out.push(c);
        }
        return out;
    }

    explore = [
        {
            title: "人气排行",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const url = this.baseUrl + "/home/api/getpage/tp/1-topestmh-" + (p - 1);
                const j = await this.getJson(url);
                const r = j.result || {};
                return {
                    comics: this.parseComicList(r.list || []),
                    maxPage: r.lastPage === true ? p : p + 1
                };
            }
        },
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                const url = this.baseUrl + "/home/Api/getDailyUpdate.html?widx=4&page=" + (p - 1) + "&limit=10";
                const j = await this.getJson(url);
                const list = Array.isArray(j.result) ? j.result : [];
                return {
                    comics: this.parseComicList(list),
                    maxPage: list.length >= 10 ? p + 1 : p
                };
            }
        }
    ];

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Math.max(1, Number(page) || 1);
            const url = this.baseUrl + "/home/api/searchk?keyword=" + encodeURIComponent(kw) + "&type=1&pageNo=" + p;
            const j = await this.getJson(url);
            const r = j.result || {};
            const list = Array.isArray(r.list) ? r.list : [];
            const maxPage = Number(r.lastPage) === 1 || r.lastPage === true ? p : (list.length >= 10 ? p + 1 : p);
            return { comics: this.parseComicList(list), maxPage: maxPage };
        }
    };

    comic = {
        loadInfo: async (id) => {
            let mid = String(id || "").trim();
            const m = mid.match(/(\d+)/);
            if (m) mid = m[1];
            if (!/^\d+$/.test(mid)) throw new Error("BoyLove：无效的漫画 ID");
            const url = this.baseUrl + "/home/book/index/id/" + mid;
            const html = await this.getText(url);
            let title = "";
            const ogT = html.match(/<meta[^>]+property="og:title"[^>]+content='([^']*)'/i) || html.match(/<meta[^>]+property="og:title"[^>]+content="([^"]*)"/i);
            if (ogT) title = this.cleanText(ogT[1]).split(" - ")[0].trim();
            if (!title) {
                const t = html.match(/<title>([^<]*)/);
                if (t) title = this.cleanText(t[1]).split(" - ")[0].trim();
            }
            if (!title) throw new Error("BoyLove：未能解析到漫画标题");
            let cover = "";
            const ogI = html.match(/<meta[^>]+property="og:image"[^>]+content='([^']*)'/i) || html.match(/<meta[^>]+property="og:image"[^>]+content="([^"]*)"/i);
            if (ogI) cover = this.coverUrl(ogI[1]);
            if (!cover) throw new Error("BoyLove：未能解析到封面图");

            let desc = "";
            const dM = html.match(/<meta[^>]+name="description"[^>]+content='([\s\S]*?)'/i) || html.match(/<meta[^>]+name="description"[^>]+content="([\s\S]*?)"/i);
            if (dM) desc = this.cleanText(dM[1].replace(/"br \/"/gi, "\n").replace(/<br\s*\/?>/gi, "\n"));
            const kwM = html.match(/<meta[^>]+name="keywords"[^>]+content='([\s\S]*?)'/i) || html.match(/<meta[^>]+name="keywords"[^>]+content="([\s\S]*?)"/i);
            const tags = {};
            if (kwM) {
                const list = this.cleanText(kwM[1]).split(/[,，]/).map((x) => x.trim()).filter(Boolean);
                if (list.length > 0) tags["标签"] = list.slice(0, 12);
            }

            const chUrl = this.baseUrl + "/home/api/chapter_list/tp/" + mid;
            const cj = await this.getJson(chUrl, url);
            const cr = cj.result || {};
            const raw = Array.isArray(cr.list) ? cr.list : [];
            if (raw.length === 0) throw new Error("BoyLove：未能解析到章节列表");
            const chapters = new Map();
            for (let i = raw.length - 1; i >= 0; i--) {
                const c = raw[i];
                if (!c || !c.id) continue;
                let name = this.cleanText(c.title || "");
                if (!name) continue;
                const path = "/home/book/capter/id/" + String(c.id);
                if (chapters.has(path)) continue;
                chapters.set(path, name);
            }
            if (chapters.size === 0) throw new Error("BoyLove：未能解析到章节列表");

            const parts = [];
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
            const html = await this.getText(url);
            let parts = 0;
            const rc = html.match(/var\s+randomClass\s*=\s*(\d+)/);
            if (rc) parts = parseInt(rc[1], 10) || 0;

            const images = [];
            const seen = {};
            const push = (u) => {
                let s = this.absUrl(u);
                if (!s || !/^https?:\/\//i.test(s)) return;
                if (!/\/bookimages\//i.test(s)) return;
                if (/\/static\//i.test(s)) return;
                if (seen[s]) return;
                seen[s] = true;
                images.push(s);
            };

            const fd = html.match(/data-original="([^"]+)"/g) || [];
            if (fd.length > 0) {
                for (const attr of fd) {
                    const m = attr.match(/data-original="([^"]+)"/);
                    if (m) push(m[1]);
                }
            }
            if (images.length === 0) {
                const im = html.match(/var\s+imageData\s*=\s*(\[[\s\S]*?\]);/);
                if (im) {
                    try {
                        const arr = JSON.parse(im[1]);
                        for (const it of arr) if (it && it.src) push(it.src);
                    } catch (e) {
                        // ignore
                    }
                }
            }
            if (images.length === 0) throw new Error("BoyLove：未能解析到章节图片");

            const outImages = parts > 1 ? images.map((u) => u + "#blparts=" + parts) : images;
            return { images: outImages };
        },

        onImageLoad: (url) => {
            const raw = String(url || "");
            let target = raw;
            let modifyImage = null;
            const idx = raw.indexOf("#blparts=");
            if (idx >= 0) {
                target = raw.slice(0, idx);
                const parts = parseInt(raw.slice(idx + "#blparts=".length), 10) || 0;
                if (parts > 1) {
                    modifyImage = `
                        function modifyImage(image) {
                            const P = ${parts};
                            const w = image.width;
                            const h = image.height;
                            if (h >= 4000 || P <= 1) return image;
                            const sw = Math.floor(w / P);
                            if (sw <= 0) return image;
                            const out = Image.empty(w, h);
                            for (let k = 1; k <= P; k++) {
                                if (k === P) {
                                    const lw = w - sw * (P - 1);
                                    out.fillImageRangeAt(w - lw, 0, image, 0, 0, lw, h);
                                } else {
                                    const xs = w - sw * k;
                                    const xd = sw * (k - 1);
                                    out.fillImageRangeAt(xd, 0, image, xs, 0, sw, h);
                                }
                            }
                            return out;
                        }
                    `;
                }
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
            domains: ["boylove.cc", "www.boylove.cc"],
            linkToId: (url) => {
                const s = String(url || "");
                let m = s.match(/boylove\.cc\/home\/book\/index\/id\/(\d+)/i);
                if (m) return m[1];
                m = s.match(/boylove\.cc\/home\/book\/capter\/id\/(\d+)/i);
                if (m) return m[1];
                return null;
            }
        }
    };
}
