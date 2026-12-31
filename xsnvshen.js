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

class Xsnvshen extends ComicSource {
    name = "秀色女神";

    key = "xsnvshen";

    version = "1.0.2";

    minAppVersion = "1.4.0";

    tags = ["A级", "写真", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/xsnvshen.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://www.xsnvshen.com";

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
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

    parseList(html) {
        const comics = [];
        const seen = {};
        const blocks = String(html || "").split(/<li class="min-h-imgall(?:_\d+)?"/).slice(1);
        for (const block of blocks) {
            const linkM = block.match(/<a href="\/album\/(\d+)"[^>]*(?:title="([^"]*)")?/);
            if (!linkM) continue;
            const id = linkM[1];
            if (!id || seen[id]) continue;
            let title = linkM[2] ? this.unescapeHtml(linkM[2]).trim() : "";
            if (!title) {
                const tM = block.match(/<div class="camLiTitleC[^"]*">[\s\S]{0,200}?<a[^>]*title="([^"]*)"/);
                if (tM) title = this.unescapeHtml(tM[1]).trim();
            }
            if (!title) continue;
            const coverM = block.match(/<img[^>]+src=['"]([^'"]+)['"]/);
            if (!coverM) continue;
            const cover = this.absUrl(coverM[1].replace(/^\/\//, "//"));
            if (!cover) continue;
            seen[id] = true;
            comics.push(new Comic({ id: id, title: title, cover: cover }));
        }
        if (comics.length === 0) {
            const re = /<div class='picbox'><a href='\/album\/(\d+)'><img src='([^']+)'[^>]*><\/a><\/div><div class='titlebox'><a href='\/album\/\d+'>([\s\S]*?)<\/a>/g;
            let m;
            while ((m = re.exec(html)) !== null) {
                const id = m[1];
                if (seen[id]) continue;
                const title = this.unescapeHtml(m[3].replace(/<[^>]+>/g, " ")).trim();
                if (!title) continue;
                seen[id] = true;
                comics.push(new Comic({ id: id, title: title, cover: this.absUrl(m[2]) }));
            }
        }
        return comics;
    }

    maxPageFrom(html, page) {
        let max = page || 1;
        const re = /[?&]p=(\d+)/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            const n = parseInt(m[1], 10);
            if (!isNaN(n) && n > max) max = n;
        }
        const opts = html.match(/#touch_page[\s\S]*?<\/select>/);
        if (opts) {
            const o = opts[0].match(/<option/g);
            if (o && o.length > max) max = o.length;
        }
        return max;
    }

    async fetchList(path, page) {
        const p = Math.max(1, Number(page) || 1);
        const clean = path.replace(/^\/+/, "");
        let url = this.baseUrl + "/" + clean;
        if (!/\/$/.test(url)) url += "/";
        if (p > 1) url += "?p=" + p;
        const html = await this.getHtml(url);
        return { comics: this.parseList(html), maxPage: this.maxPageFrom(html, p) };
    }

    explore = [
        {
            title: "最新图集",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchList("album/new/", page);
            }
        },
        {
            title: "热门图集",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchList("album/", page);
            }
        }
    ];

    category = {
        title: "秀色女神",
        parts: [
            {
                name: "分类",
                type: "fixed",
                categories: ["全部", "岛国美女", "高清写真"],
                itemType: "category",
                categoryParams: ["album/", "album/t108/", "album/hd/"]
            }
        ],
        enableRankingPage: false
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const path = String(param || "album/");
            return await this.fetchList(path, page);
        }
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const url = this.baseUrl + "/search?w=" + encodeURIComponent(kw);
            const html = await this.getHtml(url);
            const comics = this.parseList(html);
            return { comics: comics, maxPage: 1 };
        }
    };

    extractImages(html) {
        const images = [];
        const seen = {};
        const start = html.indexOf('id="arcbox"');
        const seg = start >= 0 ? html.slice(start) : html;
        const re = /(?:src|datafull|data-original)=['"]([^'"]+)['"]/g;
        let m;
        while ((m = re.exec(seg)) !== null) {
            let u = String(m[1] || "").trim();
            if (!u || u.indexOf("res.xsnvshen.com") !== -1 || /\/images\/|navhot|logo|icon/i.test(u)) continue;
            if (u.indexOf("img.xsnvshen.com/album/") === -1) continue;
            if (/thumb_/.test(u)) continue;
            if (!/\/album\/\d+\/\d+\/\d+\.(?:jpg|jpeg|png|webp)(?:[?#]|$)/i.test(u)) continue;
            if (u.indexOf("//") === 0) u = "https:" + u;
            if (u.indexOf("/") === 0) u = this.baseUrl + u;
            if (seen[u]) continue;
            seen[u] = true;
            images.push(u);
        }
        return images;
    }

    parseDetail(html, id) {
        const h1 = html.match(/<div class="swp-tit[^"]*"[^>]*>[\s\S]{0,200}?<h1[^>]*>([\s\S]*?)<\/h1>/) || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
        let title = h1 ? this.unescapeHtml(h1[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim() : "";
        if (!title) {
            const t = html.match(/<title>([^<]*)/);
            title = t ? this.unescapeHtml(t[1]).split("_")[0].trim() : ("秀色女神 #" + id);
        }
        const infoM = html.match(/id="time"[^>]*>([\s\S]*?)<\/em>/);
        let date = "";
        let total = 0;
        if (infoM) {
            const raw = this.unescapeHtml(infoM[1]);
            const dm = raw.match(/(\d{4}-\d{2}-\d{2})/);
            if (dm) date = dm[1];
            const cm = raw.match(/共\s*(\d+)\s*张/);
            if (cm) total = parseInt(cm[1], 10) || 0;
        }
        const tags = {};
        const tagList = [];
        const tagRe = /<a[^>]+href="\/album\/t\d+\/"[^>]*>([^<]+)<\/a>/g;
        let tm;
        while ((tm = tagRe.exec(html)) !== null) {
            const t = this.unescapeHtml(tm[1]).trim();
            if (t && tagList.indexOf(t) === -1) tagList.push(t);
        }
        const girlM = html.match(/<a[^>]+href="\/girl\/\d+"[^>]*>([^<]+)<\/a>/);
        if (girlM) {
            const g = this.unescapeHtml(girlM[1]).trim();
            if (g) tagList.unshift(g);
        }
        if (tagList.length > 0) tags["标签"] = tagList;

        let desc = "";
        const pM = html.match(/<div id="arcbox"[^>]*>\s*<p[^>]*>([\s\S]*?)<\/p>/);
        if (pM) desc = this.unescapeHtml(pM[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

        let maxPage = 1;
        const pre = new RegExp("/album/" + id + "\\?p=(\\d+)", "g");
        let pm;
        while ((pm = pre.exec(html)) !== null) {
            const n = parseInt(pm[1], 10);
            if (!isNaN(n) && n > maxPage) maxPage = n;
        }
        if (total > 0) {
            const calc = Math.ceil(total / 10);
            if (calc > maxPage) maxPage = calc;
        }
        return { title: title, date: date, total: total, tags: tags, desc: desc, maxPage: maxPage };
    }

    comic = {
        loadInfo: async (id) => {
            const cid = String(id || "").trim().replace(/\D+/g, "");
            if (!cid) throw new Error("秀色女神：无效的相册 ID");
            const url = this.baseUrl + "/album/" + cid;
            const html = await this.getHtml(url);
            const d = this.parseDetail(html, cid);
            let images = this.extractImages(html);
            if (images.length === 0) {
                const cm = html.match(/<img[^>]+src=['"](\/\/img\.xsnvshen\.com\/thumb_205x308\/album\/[^'"]+)['"]/);
                if (cm) images = [this.absUrl(cm[1])];
            }
            if (images.length === 0) throw new Error("秀色女神：未能解析到相册图片");
            const chapters = new Map();
            chapters.set(cid, "全一话 (" + (d.total || d.maxPage * 10) + "P)");
            const descParts = [];
            if (d.date) descParts.push("更新: " + d.date);
            if (d.total) descParts.push("共 " + d.total + " 张");
            if (d.desc) descParts.push(d.desc.slice(0, 300));
            return new ComicDetails({
                title: d.title,
                cover: images[0],
                description: descParts.join(" · "),
                tags: d.tags,
                chapters: chapters,
                updateTime: d.date || undefined,
                url: url
            });
        },

        loadEp: async (comicId, epId) => {
            const cid = String(comicId || "").trim().replace(/\D+/g, "");
            if (!cid) throw new Error("秀色女神：无效的相册 ID");
            const base = this.baseUrl + "/album/" + cid;
            const firstHtml = await this.getHtml(base);
            const d = this.parseDetail(firstHtml, cid);
            let images = this.extractImages(firstHtml);
            for (let p = 2; p <= d.maxPage; p++) {
                try {
                    const h = await this.getHtml(base + "?p=" + p, base);
                    const more = this.extractImages(h);
                    for (const im of more) {
                        if (images.indexOf(im) === -1) images.push(im);
                    }
                } catch (e) { }
            }
            if (images.length === 0) throw new Error("秀色女神：未能解析到相册图片");
            return { images: images };
        },

        onImageLoad: (url) => {
            const rawUrl = String(url || "");
            const m = rawUrl.match(/img\.xsnvshen\.com\/(?:thumb_\d+x\d+\/)?album\/\d+\/(\d+)\//);
            const ref = m ? (this.baseUrl + "/album/" + m[1]) : (this.baseUrl + "/album/");
            const hdrs = {
                "User-Agent": this.UA,
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                "Referer": ref
            };
            const canFallback = rawUrl.indexOf("img.xsnvshen.com/album/") !== -1;
            return {
                url: rawUrl,
                headers: hdrs,
                onLoadFailed: canFallback
                    ? () => ({
                        url: rawUrl.replace("img.xsnvshen.com/album/", "img.xsnvshen.com/thumb_600x900/album/"),
                        headers: hdrs
                    })
                    : undefined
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
            domains: ["xsnvshen.com", "www.xsnvshen.com", "m.xsnvshen.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/xsnvshen\.com\/album\/(\d+)/i);
                return m ? m[1] : null;
            }
        }
    };
}
