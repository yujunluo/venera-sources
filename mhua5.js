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

class Mhua5 extends ComicSource {
    name = "漫画屋";

    key = "mhua5";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "综合", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/mhua5.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://www.mhua5.com";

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
        // 通用卡片：common-comic-item / in-comic--type-b / top-list__item
        const blocks = [];
        const re = /<div class="(?:common-comic-item|in-comic--type-b[^"]*|top-list__item[^"]*)"[^>]*>/g;
        let m;
        while ((m = re.exec(src)) !== null) blocks.push({ start: m.index, head: m[0].length });
        for (let i = 0; i < blocks.length; i++) {
            const seg = src.slice(blocks[i].start, i + 1 < blocks.length ? blocks[i + 1].start : blocks[i].start + 4000);
            const linkM = seg.match(/href="\/index\.php\/comic\/([a-zA-Z0-9_-]+)"/);
            if (!linkM) continue;
            const id = "/index.php/comic/" + linkM[1];
            if (seen[id]) continue;
            let title = "";
            const tM = seg.match(/<p class="comic(?:__title|-title)"[^>]*>[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/) ||
                seg.match(/<a[^>]+href="\/index\.php\/comic\/[^"]+"[^>]*>([\s\S]*?)<\/a>/);
            if (tM) title = this.cleanText(tM[1]);
            if (!title) {
                const altM = seg.match(/<img[^>]+alt="([^"]+)"/);
                if (altM) title = this.cleanText(altM[1]);
            }
            if (!title) continue;
            const imgM = seg.match(/<img[^>]+data-original="([^"]+)"/) || seg.match(/<img[^>]+src="([^"]+)"/);
            if (!imgM) continue;
            const cover = this.absUrl(imgM[1]);
            if (!cover) continue;
            seen[id] = true;
            comics.push(new Comic({ id: id, title: title, cover: cover }));
        }
        return comics;
    }

    explore = [
        {
            title: "最近更新",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                if (p > 1) return { comics: [], maxPage: 1 };
                const html = await this.getHtml(this.baseUrl + "/index.php/custom/update");
                return { comics: this.parseCards(html), maxPage: 1 };
            }
        },
        {
            title: "人气排行",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                if (p > 1) return { comics: [], maxPage: 1 };
                const html = await this.getHtml(this.baseUrl + "/index.php/custom/top");
                return { comics: this.parseCards(html), maxPage: 1 };
            }
        }
    ];

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Math.max(1, Number(page) || 1);
            const url = this.baseUrl + "/index.php/search?key=" + encodeURIComponent(kw);
            const html = await this.getHtml(url);
            return { comics: this.parseCards(html), maxPage: 1 };
        }
    };

    parseDetail(html) {
        const titleM = html.match(/<p class="comic-title j-comic-title"[^>]*>([\s\S]*?)<\/p>/) || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
        let title = titleM ? this.cleanText(titleM[1]) : "";
        if (!title) {
            const t = html.match(/<title>([^<]*)/);
            title = t ? this.cleanText(t[1]).split("-")[0].trim() : "";
        }
        let cover = "";
        const covM = html.match(/<div class="de-info__cover">[\s\S]{0,300}?<img[^>]+(?:data-original|src)="([^"]+)"/) ||
            html.match(/<div class="de-info__bg"[^>]+style="[^"]*url\(['"]?([^'")]+)['"]?\)/);
        if (covM) cover = this.absUrl(covM[1]);

        const authorM = html.match(/<div class="comic-author">[\s\S]*?<span class="name">[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/);
        const author = authorM ? this.cleanText(authorM[1]) : "";

        const tags = [];
        const tagRe = /<div class="comic-status">([\s\S]*?)<\/div>/;
        const tagSeg = (html.match(tagRe) || ["", ""])[1];
        let m;
        const aRe = /href="\/index\.php\/category\/tags\/\d+"[^>]*>([\s\S]*?)<\/a>/g;
        while ((m = aRe.exec(tagSeg)) !== null) {
            const t = this.cleanText(m[1]);
            if (t && tags.indexOf(t) === -1) tags.push(t);
        }
        const tagMap = {};
        if (tags.length > 0) tagMap["标签"] = tags;
        if (author) tagMap["作者"] = [author];

        let desc = "";
        const dM = html.match(/<p class="intro-total">([\s\S]*?)<\/p>/) || html.match(/<p class="intro">([\s\S]*?)<\/p>/);
        if (dM) desc = this.cleanText(dM[1]);

        let status = "";
        const stM = html.match(/(连载中|已完结|已下架)/);
        if (stM) status = stM[1];

        return { title: title, cover: cover, tags: tagMap, desc: desc, status: status };
    }

    parseChapters(html) {
        const chapters = [];
        const seen = {};
        const re = /<a[^>]+class="[^"]*j-chapter-link[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            const href = m[1];
            if (!/\/index\.php\/chapter\/\d+/.test(href)) continue;
            const name = this.cleanText(m[2]);
            if (!name || seen[href]) continue;
            seen[href] = true;
            chapters.push([href, name]);
        }
        return chapters;
    }

    comic = {
        loadInfo: async (id) => {
            let path = String(id || "").trim();
            if (/^https?:\/\//i.test(path)) {
                const m = path.match(/^https?:\/\/[^\/]+(\/.*)$/);
                path = m ? m[1] : "";
            }
            if (path.indexOf("/") !== 0) path = "/" + path;
            const url = this.absUrl(path);
            const html = await this.getHtml(url);
            const d = this.parseDetail(html);
            if (!d.cover) throw new Error("漫画屋：未能解析到封面图");
            const raw = this.parseChapters(html);
            if (raw.length === 0) throw new Error("漫画屋：未能解析到章节列表");
            const chapters = new Map();
            for (const pair of raw) chapters.set(pair[0], pair[1]);
            const descParts = [];
            if (d.status) descParts.push("状态: " + d.status);
            if (d.desc) descParts.push(d.desc);
            return new ComicDetails({
                title: d.title,
                cover: d.cover,
                description: descParts.join("\n"),
                tags: d.tags,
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
            const images = [];
            const seen = {};
            const re = /<img[^>]+class="[^"]*lazy-read[^"]*"[^>]*>/g;
            let m;
            while ((m = re.exec(html)) !== null) {
                const tag = m[0];
                const uM = tag.match(/data-original="([^"]+)"/) || tag.match(/src="([^"]+)"/);
                if (!uM) continue;
                const u = this.absUrl(uM[1]);
                if (!u || !/^https?:\/\//i.test(u)) continue;
                if (/lazyload_img|bg_loadimg/i.test(u)) continue;
                if (seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
            if (images.length === 0) throw new Error("漫画屋：未能解析到章节图片");
            return { images: images };
        },

        onImageLoad: (url) => {
            const cfgFor = (u, idx) => {
                const hosts = ["static-tw.bzmgcn.com", "s1.baozicdn.com"];
                let target = String(u || "");
                if (/^https?:\/\/s1\.baozimh\.com\//i.test(target)) {
                    target = target.replace(/^https?:\/\/s1\.baozimh\.com\//i, "https://" + hosts[idx] + "/");
                }
                const cfg = {
                    url: target,
                    headers: {
                        "User-Agent": this.UA,
                        "Referer": this.baseUrl + "/"
                    }
                };
                if (idx + 1 < hosts.length && /bzmgcn|baozicdn/i.test(target)) {
                    const curHost = hosts[idx];
                    cfg.onLoadFailed = () => cfgFor(String(u).replace(/^https?:\/\/s1\.baozimh\.com\//i, "https://" + hosts[idx + 1] + "/"), idx + 1);
                }
                return cfg;
            };
            return cfgFor(url, 0);
        },

        onThumbnailLoad: (url) => {
            return {
                url: url,
                headers: {
                    "User-Agent": this.UA
                }
            };
        },

        link: {
            domains: ["mhua5.com", "www.mhua5.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/mhua5\.com(\/index\.php\/comic\/[a-zA-Z0-9_-]+)/i);
                return m ? m[1] : null;
            }
        }
    };
}
