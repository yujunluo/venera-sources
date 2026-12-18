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

class XiuTaku extends ComicSource {
    name = "秀人图集";

    key = "xiutaku";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "写真", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/xiutaku.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://xiutaku.com";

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
        const blocks = String(html || "").split(/<div class="items-row\b/).slice(1);
        for (const block of blocks) {
            const idM = block.match(/data-id="(\d+)"/) || block.match(/href="\/(\d+)"/);
            if (!idM) continue;
            const id = idM[1];
            if (seen[id]) continue;
            const titleM = block.match(/<h2[^>]*>\s*<a[^>]*>([\s\S]*?)<\/a>/) || block.match(/<a[^>]*title="([^"]+)"/);
            const coverM = block.match(/<img[^>]+src="([^"]+)"/);
            const title = titleM ? this.unescapeHtml(titleM[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim() : "";
            if (!title) continue;
            const cover = coverM ? this.absUrl(coverM[1]) : "";
            if (!cover) continue;
            seen[id] = true;
            comics.push(new Comic({ id: id, title: title, cover: cover }));
        }
        return comics;
    }

    maxPageFrom(html, startParam) {
        let maxStart = 0;
        const re = new RegExp("[?&]" + startParam + "=(\\d+)", "g");
        let m;
        while ((m = re.exec(html)) !== null) {
            const n = parseInt(m[1], 10);
            if (!isNaN(n) && n > maxStart) maxStart = n;
        }
        const hasNext = /class="pagination-next"[^>]*href="[^"]+"[^>]*>/i.test(html) && !/class="pagination-next"[^>]*disabled/i.test(html);
        if (!hasNext && maxStart === 0) return 1;
        return Math.floor(maxStart / 20) + 2;
    }

    async fetchList(url) {
        const html = await this.getHtml(url);
        const comics = this.parseList(html);
        // 以当前 start 计算最大页：start 每页 20
        let maxStart = 0;
        const re = /[?&]start=(\d+)/g;
        let m;
        while ((m = re.exec(html)) !== null) {
            const n = parseInt(m[1], 10);
            if (!isNaN(n) && n > maxStart) maxStart = n;
        }
        let maxPage = Math.floor(maxStart / 20) + 2;
        const curM = String(url).match(/[?&]start=(\d+)/);
        const curPage = curM ? (Math.floor(parseInt(curM[1], 10) / 20) + 1) : 1;
        if (maxPage < curPage) maxPage = curPage;
        return { comics: comics, maxPage: maxPage };
    }

    explore = [
        {
            title: "最新图集",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                return await this.fetchList(this.baseUrl + "/?start=" + ((p - 1) * 20));
            }
        },
        {
            title: "热门图集",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                return await this.fetchList(this.baseUrl + "/hot?start=" + ((p - 1) * 20));
            }
        }
    ];

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Math.max(1, Number(page) || 1);
            const url = this.baseUrl + "/?search=" + encodeURIComponent(kw) + "&start=" + ((p - 1) * 20);
            const res = await this.fetchList(url);
            if (res.comics.length === 0 && p === 1) {
                // 兜底：部分镜像只支持 /search/<kw> 路径
                try {
                    const html = await this.getHtml(this.baseUrl + "/search/" + encodeURIComponent(kw));
                    const comics = this.parseList(html);
                    if (comics.length > 0) return { comics: comics, maxPage: 1 };
                } catch (e) { }
            }
            return res;
        }
    };

    parseDetail(html, id) {
        const titleM = html.match(/<div class="article-header"[^>]*>[\s\S]*?<h1[^>]*>([\s\S]*?)<\/h1>/) ||
            html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
        const title = titleM ? this.unescapeHtml(titleM[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim() : ("秀人图集 #" + id);

        let cover = "";
        const imgM = html.match(/<meta property="og:image" content="([^"]+)"/) || html.match(/<div class="article-fulltext[^"]*"[^>]*>[\s\S]{0,300}?<img[^>]+src="([^"]+)"/);
        if (imgM) cover = this.absUrl(imgM[1]);
        if (!cover) {
            const anyImg = html.match(/<img[^>]+src="(https?:\/\/[^"]*xiutaku[^"]*)"/);
            if (anyImg) cover = anyImg[1];
        }

        const infoM = html.match(/<div class="article-info"[^>]*>[\s\S]{0,120}?<small[^>]*>([\s\S]*?)<\/small>/);
        let date = "";
        let timeUpload = "";
        if (infoM) {
            const raw = this.unescapeHtml(infoM[1]).replace(/\s+/g, " ").trim();
            const dm = raw.match(/(\d{1,2}):(\d{2})\s+(\d{1,2})-(\d{1,2})-(\d{4})/);
            if (dm) {
                const y = dm[5], mo = dm[4].padStart(2, "0"), d = dm[3].padStart(2, "0");
                date = y + "-" + mo + "-" + d;
                timeUpload = date + " " + dm[1].padStart(2, "0") + ":" + dm[2] + ":00";
            }
        }
        const descM = html.match(/<div class="article-info"[^>]*>([\s\S]*?)<\/div>\s*<hr/);
        const desc = descM ? this.unescapeHtml(descM[1].replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim() : "";

        const tags = {};
        const tagRe = /<a class="tag[^"]*"[^>]*>\s*<span>#?([^<]+)<\/span>/g;
        let tm;
        const tagList = [];
        while ((tm = tagRe.exec(html)) !== null) {
            const t = this.unescapeHtml(tm[1]).trim();
            if (t) tagList.push(t);
        }
        if (tagList.length > 0) tags["标签"] = tagList;

        let maxPage = 1;
        const pageRe = /href="[^"]*[?&]page=(\d+)"/g;
        let pm;
        while ((pm = pageRe.exec(html)) !== null) {
            const n = parseInt(pm[1], 10);
            if (!isNaN(n) && n > maxPage) maxPage = n;
        }
        return { title: title, cover: cover, date: date, timeUpload: timeUpload, desc: desc, tags: tags, maxPage: maxPage };
    }

    extractImages(html) {
        const imgs = [];
        const seen = {};
        const start = html.indexOf('class="article-fulltext"');
        const seg = start >= 0 ? html.slice(start) : html;
        const re = /<img[^>]+src="([^"]+)"/g;
        let m;
        while ((m = re.exec(seg)) !== null) {
            const u = this.absUrl(m[1]);
            if (!u || !/^https?:\/\//i.test(u)) continue;
            if (seen[u]) continue;
            seen[u] = true;
            imgs.push(u);
        }
        return imgs;
    }

    comic = {
        loadInfo: async (id) => {
            const cid = String(id || "").trim().replace(/\D+/g, "");
            if (!cid) throw new Error("秀人图集：无效的图集 ID");
            const url = this.baseUrl + "/" + cid;
            const html = await this.getHtml(url);
            const d = this.parseDetail(html, cid);
            if (!d.cover) {
                const imgs = this.extractImages(html);
                if (imgs.length > 0) d.cover = imgs[0];
            }
            if (!d.cover) throw new Error("秀人图集：未能解析封面图");
            const chapters = new Map();
            chapters.set(cid, "全一话 (" + d.maxPage + "页)");
            const descParts = [];
            if (d.timeUpload || d.date) descParts.push("日期: " + (d.date || d.timeUpload));
            if (d.desc) descParts.push(d.desc.slice(0, 300));
            return new ComicDetails({
                title: d.title,
                cover: d.cover,
                description: descParts.join("\n"),
                tags: d.tags,
                chapters: chapters,
                updateTime: d.timeUpload || undefined,
                url: url
            });
        },

        loadEp: async (comicId, epId) => {
            const cid = String(comicId || "").trim().replace(/\D+/g, "");
            if (!cid) throw new Error("秀人图集：无效的图集 ID");
            const url = this.baseUrl + "/" + cid;
            const firstHtml = await this.getHtml(url);
            const d = this.parseDetail(firstHtml, cid);
            let images = this.extractImages(firstHtml);
            if (d.maxPage > 1) {
                for (let p = 2; p <= d.maxPage; p++) {
                    const h = await this.getHtml(url + "?page=" + p, url);
                    const more = this.extractImages(h);
                    for (const im of more) {
                        if (images.indexOf(im) === -1) images.push(im);
                    }
                }
            }
            if (images.length === 0) throw new Error("秀人图集：未能解析到图集图片");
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
            domains: ["xiutaku.com", "www.xiutaku.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/xiutaku\.com\/(\d+)/i);
                return m ? m[1] : null;
            }
        }
    };
}
