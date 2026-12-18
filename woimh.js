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

class WoAiManhua extends ComicSource {
    name = "我爱漫画";

    key = "woimh";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "综合", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/woimh.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://www.woimh.com";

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
        const blocks = String(html || "").split('<div class="mh-item">').slice(1);
        for (const block of blocks) {
            const linkM = block.match(/<a href="(\/book\/[^"]+)"[^>]*title="([^"]*)"/) || block.match(/<a href="(\/book\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/);
            if (!linkM) continue;
            const id = linkM[1];
            if (!id || seen[id]) continue;
            let title = this.unescapeHtml(linkM[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
            if (!title) {
                const tM = block.match(/<h2 class="title">[\s\S]{0,300}?<a[^>]*>([\s\S]*?)<\/a>/);
                if (tM) title = this.unescapeHtml(tM[1].replace(/<[^>]+>/g, " ")).trim();
            }
            if (!title) continue;
            let cover = "";
            const bgM = block.match(/background-image:\s*url\(([^)]+)\)/);
            if (bgM) cover = this.absUrl(bgM[1].replace(/['"]/g, ""));
            if (!cover) {
                const imgM = block.match(/<img[^>]+src=[\'"]([^\'"]+)[\'"]/);
                if (imgM) cover = this.absUrl(imgM[1]);
            }
            if (!cover) continue;
            cover = cover.replace(/^https?:\/\/pic\.woimh\.com\//, "https://tu.petatt.cn/");
            seen[id] = true;
            comics.push(new Comic({ id: id, title: title, cover: cover }));
        }
        return comics;
    }

    maxPageFrom(html, page) {
        let max = page || 1;
        const re = /[?&]page=(\d+)/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            const n = parseInt(m[1], 10);
            if (!isNaN(n) && n > max) max = n;
        }
        return max;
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
                return await this.fetchList(this.baseUrl + "/booklist?last=1&page=" + p, p);
            }
        },
        {
            title: "全部漫画",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                return await this.fetchList(this.baseUrl + "/booklist?page=" + p, p);
            }
        }
    ];

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const url = this.baseUrl + "/search?keyword=" + encodeURIComponent(kw);
            const html = await this.getHtml(url);
            return { comics: this.parseCards(html), maxPage: 1 };
        }
    };

    parseDetail(html, id) {
        let title = "";
        const h1 = html.match(/<div class="banner_detail_form">[\s\S]{0,1200}?<h1[^>]*>([\s\S]*?)<\/h1>/) || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
        if (h1) title = this.unescapeHtml(h1[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
        if (!title) {
            const t = html.match(/<title>([^<]*)/);
            title = t ? this.unescapeHtml(t[1]).split("_")[0].trim() : "";
        }

        let cover = "";
        const covM = html.match(/<div class="cover">\s*<img[^>]+src=[\'"]([^\'"]+)[\'"]/) || html.match(/<img class="banner_detail_bg"[^>]+src=[\'"]([^\'"]+)[\'"]/);
        if (covM) cover = this.absUrl(covM[1]).replace(/^https?:\/\/pic\.woimh\.com\//, "https://tu.petatt.cn/");

        const textAll = this.unescapeHtml(html.replace(/<[^>]+>/g, "\n")).replace(/&nbsp;/g, " ");
        let author = "";
        const am = textAll.match(/作者：\s*([^\n]+)/);
        if (am) author = am[1].trim();
        let status = "";
        const sm = textAll.match(/状态：\s*([^\n]+)/);
        if (sm) status = sm[1].trim();
        let updateTime = "";
        const um = textAll.match(/更新时间：\s*(\d{4}-\d{2}-\d{2})/);
        if (um) updateTime = um[1];

        let desc = "";
        const cm = html.match(/<p class="content"[^>]*>([\s\S]*?)<\/p>/);
        if (cm) desc = this.unescapeHtml(cm[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

        const tags = {};
        if (author) tags["作者"] = [author];
        const tagList = [];
        const tagRe = /href="\/booklist\/\?tag=[^"]*"[^>]*>([^<]+)<\/a>/g;
        let tm;
        while ((tm = tagRe.exec(html)) !== null) {
            const t = this.unescapeHtml(tm[1]).trim();
            if (t && tagList.indexOf(t) === -1) tagList.push(t);
        }
        if (tagList.length > 0) tags["标签"] = tagList;
        const areaM = html.match(/href="\/booklist\/\?area=\d+"[^>]*>([^<]+)<\/a>/);
        if (areaM) {
            const a = this.unescapeHtml(areaM[1]).trim();
            if (a) tags["地区"] = [a];
        }
        return { title: title, cover: cover, author: author, status: status, updateTime: updateTime, desc: desc, tags: tags };
    }

    parseChapters(html) {
        const chapters = [];
        const seen = {};
        const start = html.indexOf('id="detail-list-select"');
        const seg = start >= 0 ? html.slice(start) : html;
        const end = seg.indexOf("</ul>");
        const scope = end >= 0 ? seg.slice(0, end) : seg;
        const re = /<a href="(\/chapter\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g;
        let m;
        while ((m = re.exec(scope)) !== null) {
            const href = m[1];
            if (seen[href]) continue;
            const name = this.unescapeHtml(m[2].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
            if (!name) continue;
            seen[href] = true;
            chapters.push([href, name]);
        }
        return chapters;
    }

    extractChapterImages(html) {
        const images = [];
        const seen = {};
        const start = html.indexOf('class="comicpage"');
        let seg = start >= 0 ? html.slice(start) : html;
        const stop = seg.indexOf("</div>\n</div>");
        const blocks = seg.split(/<div[^>]*>/);
        for (const b of blocks) {
            if (/display:\s*none/i.test(b.slice(0, 60))) continue;
            const m = b.match(/<img[^>]+(?:data-original|data-src|src)=[\'"]([^\'"]+)[\'"]/);
            if (!m) continue;
            let u = this.absUrl(m[1]);
            if (!/^https?:\/\//i.test(u)) continue;
            if (u.indexOf("data:image") === 0) continue;
            if (seen[u]) continue;
            seen[u] = true;
            images.push(u);
        }
        if (images.length === 0) {
            const re = /<img[^>]+(?:data-original|data-src)=[\'"]([^\'"]+)[\'"]/g;
            let m;
            while ((m = re.exec(seg)) !== null) {
                const u = this.absUrl(m[1]);
                if (!/^https?:\/\//i.test(u)) continue;
                if (seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
        }
        return images;
    }

    comic = {
        loadInfo: async (id) => {
            let path = String(id || "").trim();
            if (!path) throw new Error("我爱漫画：无效的漫画地址");
            if (/^https?:\/\//i.test(path)) {
                const m = path.match(/^https?:\/\/[^\/]+(\/.*)$/);
                path = m ? m[1] : "";
            }
            if (path.indexOf("/") !== 0) path = "/" + path;
            const url = this.absUrl(path);
            const html = await this.getHtml(url);
            const d = this.parseDetail(html, path);
            if (!d.cover) throw new Error("我爱漫画：未能解析到封面图");
            const rawChapters = this.parseChapters(html);
            if (rawChapters.length === 0) throw new Error("我爱漫画：未能解析到章节列表");
            const chapters = new Map();
            for (const pair of rawChapters) {
                chapters.set(pair[0], pair[1]);
            }
            const descParts = [];
            if (d.status) descParts.push("状态: " + d.status);
            if (d.updateTime) descParts.push("更新: " + d.updateTime);
            if (d.desc) descParts.push(d.desc);
            return new ComicDetails({
                title: d.title || "我爱漫画",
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
            const images = this.extractChapterImages(html);
            if (images.length === 0) throw new Error("我爱漫画：未能解析到章节图片（可能需要登录或已下架）");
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
            domains: ["woimh.com", "www.woimh.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/\/book\/([^"?#\/]+)/i);
                return m ? ("/book/" + m[1]) : null;
            }
        }
    };
}
