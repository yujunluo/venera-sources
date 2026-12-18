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

class MikaGogo extends ComicSource {
    name = "米卡插画";

    key = "mikagogo";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "写真", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/mikagogo.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://mikagogo.com";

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

    parseCards(html) {
        const comics = [];
        const seen = {};
        const re = /<div class="kzpost-data">([\s\S]*?)<\/div>\s*<\/div>\s*<\/a>/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            const block = m[1];
            const linkM = block.match(/<a[^>]+href="https?:\/\/[^"\/]+\/(\d+)\/?"/) || block.match(/<a[^>]+href="([^"]+)"/);
            if (!linkM) continue;
            let id = "";
            const idMatch = linkM[1].match(/^(\d+)$/);
            if (idMatch) id = idMatch[1];
            else {
                const um = linkM[1].match(/\/(\d+)\/?$/);
                if (um) id = um[1];
            }
            if (!id || seen[id]) continue;
            const titleM = block.match(/class="posr-tit"[^>]*>([\s\S]*?)<\/div>/) || block.match(/title="([^"]+)"/);
            const title = titleM ? this.unescapeHtml(titleM[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim() : "";
            if (!title) continue;
            const coverM = block.match(/data-original="([^"]+)"/) || block.match(/<img[^>]+src="([^"]+)"/);
            const cover = coverM ? this.absUrl(coverM[1]) : "";
            if (!cover) continue;
            seen[id] = true;
            comics.push(new Comic({ id: id, title: title, cover: cover }));
        }
        if (comics.length === 0) {
            // 兜底：宽松匹配 kzpost-data 下的文章链接
            const re2 = /<div class="kzpost-data">[\s\S]{0,2200}?href="https?:\/\/mikagogo\.com\/(\d+)"[\s\S]{0,900}?data-original="([^"]+)"[\s\S]{0,500}?title="([^"]+)"/g;
            while ((m = re2.exec(html)) !== null) {
                const id = m[1];
                if (seen[id]) continue;
                seen[id] = true;
                comics.push(new Comic({ id: id, title: this.unescapeHtml(m[3]).trim(), cover: this.absUrl(m[2]) }));
            }
        }
        return comics;
    }

    maxPage(html, basePath, sep) {
        let max = 1;
        const re = new RegExp(sep.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(\\d+)", "g");
        let m;
        while ((m = re.exec(html)) !== null) {
            const n = parseInt(m[1], 10);
            if (!isNaN(n) && n > max) max = n;
        }
        return max;
    }

    async fetchList(path, page) {
        const p = Math.max(1, Number(page) || 1);
        let url;
        if (p <= 1) url = this.baseUrl + path;
        else url = this.baseUrl + path.replace(/\/$/, "") + "/page/" + p + "/";
        const html = await this.getHtml(url);
        const comics = this.parseCards(html);
        let maxPage = p;
        const re = new RegExp("href=\"[^\"]*" + path.replace(/\/$/, "") + "\\/page\\/(\\d+)", "g");
        let m;
        while ((m = re.exec(html)) !== null) {
            const n = parseInt(m[1], 10);
            if (!isNaN(n) && n > maxPage) maxPage = n;
        }
        return { comics: comics, maxPage: maxPage };
    }

    explore = [
        {
            title: "最新更新",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchList("/", page);
            }
        },
        {
            title: "COSPLAY",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchList("/cosplay/", page);
            }
        },
        {
            title: "动漫壁纸",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.fetchList("/acg-wallpaper/", page);
            }
        }
    ];

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Math.max(1, Number(page) || 1);
            const url = p <= 1
                ? this.baseUrl + "/?s=" + encodeURIComponent(kw)
                : this.baseUrl + "/page/" + p + "/?s=" + encodeURIComponent(kw);
            const html = await this.getHtml(url);
            const comics = this.parseCards(html);
            let maxPage = p;
            const re = /href="[^"]*\/page\/(\d+)\/\?s=/g;
            let m;
            while ((m = re.exec(html)) !== null) {
                const n = parseInt(m[1], 10);
                if (!isNaN(n) && n > maxPage) maxPage = n;
            }
            return { comics: comics, maxPage: maxPage };
        }
    };

    extractGalleryImages(html) {
        const images = [];
        const seen = {};
        const start = html.indexOf('id="content"');
        const seg = start >= 0 ? html.slice(start) : html;
        const re = /<div class="hig-item"[\s\S]{0,900}?<img[^>]+src="([^"]+)"/g;
        let m;
        while ((m = re.exec(seg)) !== null) {
            const u = this.absUrl(m[1]);
            if (!u || !/^https?:\/\//i.test(u)) continue;
            if (u.indexOf("/images/") !== -1 || u.indexOf("/wp-content/") !== -1) continue;
            if (seen[u]) continue;
            seen[u] = true;
            images.push(u);
        }
        if (images.length === 0) {
            const re2 = /<div class="content_left"[\s\S]*?$/;
            const all = seg.match(/<img[^>]+src="([^"]+)"/g) || [];
            for (const tag of all) {
                const um = tag.match(/src="([^"]+)"/);
                if (!um) continue;
                const u = this.absUrl(um[1]);
                if (!/^https?:\/\//i.test(u)) continue;
                if (u.indexOf(this.baseUrl) === 0 && u.indexOf("/wp-content/uploads/") === -1) continue;
                if (u.indexOf("/images/") !== -1) continue;
                if (seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
        }
        return images;
    }

    parseDetail(html, id) {
        const h1 = html.match(/<div class="kz-single-data">[\s\S]{0,400}?<h1[^>]*>([\s\S]*?)<\/h1>/) || html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
        let title = h1 ? this.unescapeHtml(h1[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim() : "";
        if (!title) {
            const t = html.match(/<title>([^<]*)/);
            title = t ? this.unescapeHtml(t[1]).split(" - ")[0].trim() : ("米卡插画 #" + id);
        }
        const tags = {};
        const tagList = [];
        const tagRe = /<a[^>]+href="https?:\/\/mikagogo\.com\/tag\/[^"]+"[^>]*>([^<]+)<\/a>/g;
        let tm;
        while ((tm = tagRe.exec(html)) !== null) {
            const t = this.unescapeHtml(tm[1]).trim();
            if (t && tagList.indexOf(t) === -1) tagList.push(t);
        }
        if (tagList.length > 0) tags["标签"] = tagList;

        let updateTime = "";
        const dm = html.match(/<span>(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})<\/span>/);
        if (dm) updateTime = dm[1];

        const descM = html.match(/<meta name="description" content="([^"]*)"/);
        const desc = descM ? this.unescapeHtml(descM[1]).trim() : "";

        let maxPage = 1;
        const re = new RegExp("https?://mikagogo\\.com/" + id + "/(\\d+)(?:/)?", "g");
        let m;
        while ((m = re.exec(html)) !== null) {
            const n = parseInt(m[1], 10);
            if (!isNaN(n) && n > maxPage) maxPage = n;
        }
        const pn = html.match(/data-max-pages="(\d+)"/);
        if (pn) {
            const n = parseInt(pn[1], 10);
            if (!isNaN(n) && n > maxPage) maxPage = n;
        }
        return { title: title, tags: tags, updateTime: updateTime, desc: desc, maxPage: maxPage };
    }

    imageHeaders(url) {
        const u = String(url || "");
        let ref = this.baseUrl + "/";
        if (/sinaimg\.cn|weibo\.com|weibocdn\.com/i.test(u)) ref = "https://weibo.com/";
        else if (/townimg\.com/i.test(u)) ref = this.baseUrl + "/";
        return {
            "User-Agent": this.UA,
            "Referer": ref
        };
    }

    comic = {
        loadInfo: async (id) => {
            const cid = String(id || "").trim().replace(/\D+/g, "");
            if (!cid) throw new Error("米卡插画：无效的文章 ID");
            const url = this.baseUrl + "/" + cid;
            const html = await this.getHtml(url);
            const d = this.parseDetail(html, cid);
            const images = this.extractGalleryImages(html);
            const cover = images.length > 0 ? images[0] : "";
            if (!cover) throw new Error("米卡插画：未能解析到文章图片");
            const chapters = new Map();
            chapters.set(cid, "全一话 (" + images.length + "图)");
            const descParts = [];
            if (d.updateTime) descParts.push("更新时间: " + d.updateTime);
            if (d.desc) descParts.push(d.desc.slice(0, 300));
            return new ComicDetails({
                title: d.title,
                cover: cover,
                description: descParts.join("\n"),
                tags: d.tags,
                chapters: chapters,
                updateTime: d.updateTime || undefined,
                url: url
            });
        },

        loadEp: async (comicId, epId) => {
            const cid = String(comicId || "").trim().replace(/\D+/g, "");
            if (!cid) throw new Error("米卡插画：无效的文章 ID");
            const url = this.baseUrl + "/" + cid;
            const html = await this.getHtml(url);
            const d = this.parseDetail(html, cid);
            let images = this.extractGalleryImages(html);
            if (d.maxPage > 1) {
                for (let p = 2; p <= d.maxPage; p++) {
                    try {
                        const h = await this.getHtml(url + "/" + p, url);
                        const more = this.extractGalleryImages(h);
                        for (const im of more) {
                            if (images.indexOf(im) === -1) images.push(im);
                        }
                    } catch (e) { }
                }
            }
            if (images.length === 0) throw new Error("米卡插画：未能解析到图片");
            return { images: images };
        },

        onImageLoad: (url) => {
            return {
                url: url,
                headers: this.imageHeaders(url)
            };
        },

        onThumbnailLoad: (url) => {
            return {
                url: url,
                headers: this.imageHeaders(url)
            };
        },

        link: {
            domains: ["mikagogo.com", "www.mikagogo.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/mikagogo\.com\/(\d+)/i);
                return m ? m[1] : null;
            }
        }
    };
}
