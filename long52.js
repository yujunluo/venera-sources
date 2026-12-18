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

class Long52 extends ComicSource {
    name = "龙禁漫";

    key = "long52";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "18+", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/long52.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://long52.com";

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
        let t = this.unescapeHtml(this.unescapeHtml(String(s || "").replace(/<[^>]+>/g, " ")));
        return t.replace(/\s+/g, " ").trim();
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
        const re = /<a[^>]*class="module-poster-item[^"]*"[^>]*>([\s\S]*?)<\/a>/g;
        let m;
        while ((m = re.exec(src)) !== null) {
            const full = m[0];
            const openEnd = full.indexOf(">");
            const open = full.slice(0, openEnd + 1);
            const inner = full.slice(openEnd + 1);
            const hrefM = open.match(/href="([^"]+)"/);
            if (!hrefM) continue;
            const href = hrefM[1].replace(/&amp;/g, "&");
            if (!/\/manhua\/\d+\.html/.test(href)) continue;
            if (seen[href]) continue;
            const titleM = inner.match(/class="module-poster-item-title"[^>]*>([\s\S]*?)<\/(?:div|p|h\d|span)>/);
            let title = titleM ? this.cleanText(titleM[1]) : "";
            if (!title) {
                const tm = open.match(/title="([^"]+)"/);
                if (tm) title = this.cleanText(tm[1]);
            }
            title = title.replace(/《/g, "").replace(/》/g, "").trim();
            if (!title) continue;
            const imgM = inner.match(/<img[^>]+data-original="([^"]+)"/) || inner.match(/<img[^>]+data-src="([^"]+)"/) || inner.match(/<img[^>]+src="([^"]+)"/);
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
        const re = /\/page\/(\d+)/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            const n = parseInt(m[1], 10);
            if (!isNaN(n) && n > max) max = n;
        }
        return max;
    }

    listUrl(path, key, sort, status, page) {
        return this.baseUrl + "/" + path + "/" + encodeURIComponent(key) + "/ob/" + sort + "/st/" + status + "/page/" + page;
    }

    async fetchList(url, page) {
        const html = await this.getHtml(url);
        return { comics: this.parseCards(html), maxPage: this.maxPageFrom(html, page) };
    }

    explore = [
        {
            title: "最新更新",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                return await this.fetchList(this.listUrl("bookcata", "all", "time", "all", p), p);
            }
        },
        {
            title: "人气排行",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                return await this.fetchList(this.listUrl("bookcata", "all", "hits", "all", p), p);
            }
        }
    ];

    category = {
        title: "龙禁漫",
        parts: [
            {
                name: "分类",
                type: "fixed",
                categories: ["全部", "韩漫", "日漫", "3D漫画", "美女", "单本"],
                itemType: "category",
                categoryParams: ["all", "韩漫", "日漫", "3D漫画", "美女", "单本"]
            }
        ],
        enableRankingPage: false
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const key = String(param || "all");
            const p = Math.max(1, Number(page) || 1);
            return await this.fetchList(this.listUrl("bookcata", key, "time", "all", p), p);
        }
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Math.max(1, Number(page) || 1);
            const url = this.listUrl("search", kw, "hits", "all", p);
            return await this.fetchList(url, p);
        }
    };

    parseDetail(html, path) {
        const h1 = html.match(/<div class="module-info-heading">[\s\S]{0,200}?<h1[^>]*>([\s\S]*?)<\/h1>/) || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
        let title = h1 ? this.cleanText(h1[1]) : "";
        title = title.replace(/^《/, "").replace(/》$/, "").trim();
        if (!title) {
            const t = html.match(/<title>([^<]*)/);
            title = t ? this.cleanText(t[1]).split("-")[0].trim() : ("龙禁漫 " + path);
        }

        let cover = "";
        const covM = html.match(/<div class="module-info-poster">[\s\S]{0,900}?<img[^>]+(?:data-original|data-src|src)="([^"]+)"/) ||
            html.match(/<img[^>]+class="[^"]*module-item-pic[^"]*"[^>]+src="([^"]+)"/);
        if (covM) cover = this.absUrl(covM[1]);

        const infoStart = html.indexOf('class="module-info-main"');
        const infoSeg = infoStart >= 0 ? html.slice(infoStart, infoStart + 20000) : html;
        const textAll = this.cleanText(infoSeg.replace(/<\/(p|div|li|h\d)>/g, "\n").replace(/<br\s*\/?>/g, "\n"));

        const tags = {};
        const tagList = [];
        const tagRe = /<div class="module-info-tag-link">([\s\S]*?)<\/div>/g;
        let tm;
        while ((tm = tagRe.exec(infoSeg)) !== null) {
            const aRe = /<a[^>]*>([^<]+)<\/a>/g;
            let am;
            while ((am = aRe.exec(tm[1])) !== null) {
                const t = this.cleanText(am[1]);
                if (t && tagList.indexOf(t) === -1) tagList.push(t);
            }
        }
        if (tagList.length > 0) tags["标签"] = tagList;

        let author = "";
        const itemRe = /<div class="module-info-item">[\s\S]*?<div class="module-info-item-title">([\s\S]*?)<\/div>[\s\S]*?<div class="module-info-item-content">([\s\S]*?)<\/div>/g;
        let im;
        while ((im = itemRe.exec(infoSeg)) !== null) {
            const label = this.cleanText(im[1]);
            const val = this.cleanText(im[2]);
            if (label.indexOf("作者") !== -1) author = val;
        }
        if (author) tags["作者"] = [author.replace(/,/g, " / ").trim()];

        let status = "";
        let updateTime = "";
        const stM = textAll.match(/(连载中|已完结|已下架)/);
        if (stM) status = stM[1];
        const upM = textAll.match(/更新[：:]\s*([^\n]{1,40})/);
        if (upM) updateTime = upM[1].trim();

        let desc = "";
        const dM = html.match(/<div class="module-info-introduction-content">([\s\S]*?)<\/div>/);
        if (dM) desc = this.cleanText(dM[1]);

        return { title: title, cover: cover, tags: tags, status: status, updateTime: updateTime, desc: desc };
    }

    parseChapters(html) {
        const chapters = [];
        const seen = {};
        const re = /<a[^>]+class="module-play-list-link"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            const href = m[1].replace(/&amp;/g, "&");
            if (!/\/manhua\/\d+\/[^"#]+\.html/.test(href)) continue;
            if (seen[href]) continue;
            const name = this.cleanText(m[2]);
            if (!name) continue;
            seen[href] = true;
            chapters.push([href, name]);
        }
        return chapters;
    }

    comic = {
        loadInfo: async (id) => {
            let path = String(id || "").trim();
            if (!path) throw new Error("龙禁漫：无效的漫画地址");
            if (/^https?:\/\//i.test(path)) {
                const m = path.match(/^https?:\/\/[^\/]+(\/.*)$/);
                path = m ? m[1] : "";
            }
            if (path.indexOf("/") !== 0) path = "/" + path;
            const url = this.absUrl(path);
            const html = await this.getHtml(url);
            const d = this.parseDetail(html, path);
            if (!d.cover) throw new Error("龙禁漫：未能解析到封面图");
            const rawChapters = this.parseChapters(html);
            if (rawChapters.length === 0) throw new Error("龙禁漫：未能解析到章节列表");
            const chapters = new Map();
            for (const pair of rawChapters) chapters.set(pair[0], pair[1]);
            const descParts = [];
            if (d.status) descParts.push("状态: " + d.status);
            if (d.updateTime) descParts.push("更新: " + d.updateTime);
            if (d.desc) descParts.push(d.desc);
            return new ComicDetails({
                title: d.title,
                cover: d.cover,
                description: descParts.join("\n"),
                tags: d.tags,
                chapters: chapters,
                updateTime: d.updateTime || undefined,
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
            const start = html.indexOf('id="m_r_imgbox_0"');
            const seg = start >= 0 ? html.slice(start) : html;
            const end = seg.indexOf('id="m_r_imgbox_1"');
            const scope = end > 0 ? seg.slice(0, end) : seg;
            const re = /<img[^>]+data-src="([^"]+)"/g;
            let m;
            while ((m = re.exec(scope)) !== null) {
                const u = this.absUrl(m[1]);
                if (!u || !/^https?:\/\//i.test(u)) continue;
                if (seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
            if (images.length === 0) throw new Error("龙禁漫：未能解析到章节图片");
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
            domains: ["long52.com", "www.long52.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/long\d*\.[a-z]+(\/manhua\/\d+\.html)/i);
                return m ? m[1] : null;
            }
        }
    };
}
