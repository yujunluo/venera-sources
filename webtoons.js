/**
 * WEBTOON 官方 (webtoons.com) Venera 漫画源
 * 版本: 1.0.1
 * 协议: 官方英文站 HTML 发现/分类/搜索/详情/章节解析，图床 webtoon-phinf.pstatic.net 需带 Referer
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
        return "源站接口鉴权异常（HTTP 401）：请稍后重试" + suffix;
    }
    if (isCfChallenge && (status === 403 || status === 503)) {
        return "触发网站 Cloudflare 人机验证拦截：请切换网络或代理节点后重试（HTTP " + status + "）" + suffix;
    }
    if (status === 403) {
        return "访问被源站拒绝（HTTP 403）：该站部分内容有地区限制，建议切换代理节点后重试" + suffix;
    }
    if (status === 404) {
        return "目标漫画或章节在源站不存在或已被下架（HTTP 404）" + suffix;
    }
    if (status === 429) {
        return "请求过于频繁被源站临时限流（HTTP 429）：请稍后重试或切换网络" + suffix;
    }
    if (status >= 500) {
        return "源站服务器暂时故障或维护中（HTTP " + status + "），请稍后重试" + suffix;
    }
    if (!status) {
        return "网络连接失败：无法连接到源站服务器，请检查网络或代理设置" + suffix;
    }
    return "请求源站失败（HTTP " + status + "），请稍后重试" + suffix;
}

class Webtoon extends ComicSource {
    name = "WEBTOON 官方";

    key = "webtoons";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["S级", "综合", "英文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/webtoons.js";

    baseUrl = "https://www.webtoons.com";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
            "Referer": referer || (this.baseUrl + "/")
        };
    }

    imageHeaders(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            "Referer": referer || (this.baseUrl + "/")
        };
    }

    unescape(str) {
        const named = {
            amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
            rsquo: "\u2019", lsquo: "\u2018", rdquo: "\u201d", ldquo: "\u201c",
            mdash: "\u2014", ndash: "\u2013", hellip: "\u2026", middot: "\u00b7",
            times: "\u00d7", copy: "\u00a9", reg: "\u00ae", trade: "\u2122"
        };
        return String(str || "")
            .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(parseInt(d, 10)))
            .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
            .replace(/&([a-zA-Z]+);/g, (m, name) => {
                const v = named[name.toLowerCase()];
                return v !== undefined ? v : m;
            });
    }

    clean(s) {
        return this.unescape(String(s || "")
            .replace(/<script[\s\S]*?<\/script>/gi, " ")
            .replace(/<style[\s\S]*?<\/style>/gi, " ")
            .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
            .replace(/<br\s*\/?>/gi, "\n")
            .replace(/<\/(p|div|li)>/gi, "\n")
            .replace(/<[^>]+>/g, " "))
            .replace(/[ \t\r]+/g, " ")
            .replace(/\n\s*\n+/g, "\n")
            .trim();
    }

    absUrl(raw) {
        let s = String(raw || "").trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.indexOf("/") !== 0) s = "/" + s;
        return this.baseUrl + s;
    }

    async getHtml(url, referer) {
        const res = await Network.get(url, this.headers(referer));
        if (res.status !== 200) throw __wbHttpErr(res);
        return res.body || "";
    }

    parseCards(html) {
        const src = String(html || "");
        const comics = [];
        const seen = {};
        const re = /<a[^>]*class="link _(?:originals_title_a|genre_title_a|card_item)"[^>]*>[\s\S]*?<\/a>/g;
        let m;
        while ((m = re.exec(src)) !== null) {
            const block = m[0];
            const hrefM = block.match(/href="([^"]+)"/);
            if (!hrefM) continue;
            let href = this.unescape(hrefM[1]);
            let path = href.replace(/^https?:\/\/[^\/]+/i, "");
            if (!/^\/en\/[^?#]+\/list\?title_no=\d+/.test(path)) continue;
            if (seen[path]) continue;

            const covM = block.match(/<img[^>]+src="([^"]+)"/);
            let cover = covM ? this.unescape(covM[1]).trim() : "";
            if (cover.indexOf("//") === 0) cover = "https:" + cover;
            if (cover && !/^https?:\/\//i.test(cover)) cover = "";

            let title = "";
            const tm = block.match(/class="title">([\s\S]*?)<\/strong>/);
            if (tm) title = this.clean(tm[1]);
            if (!title) {
                const altM = block.match(/<img[^>]+alt="([^"]+)"/);
                if (altM) title = this.clean(altM[1]);
            }
            if (!title) {
                const slugM = path.match(/^\/en\/[^\/]+\/([^\/?#]+)\/list/);
                if (slugM) title = slugM[1].replace(/-/g, " ");
            }
            if (!title) continue;

            seen[path] = true;
            comics.push(new Comic({ id: path, title: title, cover: cover }));
        }
        return comics;
    }

    async fullList(path) {
        this._fullCache = this._fullCache || {};
        if (!this._fullCache[path]) {
            this._fullCache[path] = (async () => {
                const html = await this.getHtml(this.baseUrl + path);
                return this.parseCards(html);
            })();
            this._fullCache[path].catch(() => { delete this._fullCache[path]; });
        }
        return await this._fullCache[path];
    }

    async pagedList(path, page) {
        const pageSize = 30;
        const p = Math.max(1, Number(page) || 1);
        const all = await this.fullList(path);
        const maxPage = Math.max(1, Math.ceil(all.length / pageSize));
        const start = (p - 1) * pageSize;
        return { comics: all.slice(start, start + pageSize), maxPage: maxPage };
    }

    explore = [
        {
            title: "原创精选",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.pagedList("/en/originals", page);
            }
        },
        {
            title: "奇幻",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.pagedList("/en/genres/fantasy", page);
            }
        },
        {
            title: "恋爱",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.pagedList("/en/genres/romance", page);
            }
        },
        {
            title: "动作",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.pagedList("/en/genres/action", page);
            }
        },
        {
            title: "剧情",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.pagedList("/en/genres/drama", page);
            }
        },
        {
            title: "喜剧",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.pagedList("/en/genres/comedy", page);
            }
        },
        {
            title: "惊悚",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.pagedList("/en/genres/thriller", page);
            }
        },
        {
            title: "恐怖",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.pagedList("/en/genres/horror", page);
            }
        },
        {
            title: "悬疑",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.pagedList("/en/genres/mystery", page);
            }
        },
        {
            title: "日常",
            type: "multiPageComicList",
            load: async (page) => {
                return await this.pagedList("/en/genres/slice-of-life", page);
            }
        }
    ];

    parseSearchCount(html) {
        const m = String(html || "").match(/<em class="number">([\d,]+)<\/em>/);
        if (!m) return 0;
        const n = parseInt(m[1].replace(/,/g, ""), 10);
        return isNaN(n) ? 0 : n;
    }

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            const p = Math.max(1, Number(page) || 1);
            if (!kw) return { comics: [], maxPage: 1 };
            const enc = encodeURIComponent(kw);
            const cvUrl = this.baseUrl + "/en/search/canvas?keyword=" + enc + (p > 1 ? "&page=" + p : "");
            const orgUrl = this.baseUrl + "/en/search/originals?keyword=" + enc;
            const safe = async (u) => {
                try { return await this.getHtml(u); } catch (e) { return ""; }
            };
            const both = await Promise.all([
                safe(cvUrl),
                p === 1 ? safe(orgUrl) : Promise.resolve("")
            ]);
            const cvHtml = both[0];
            const orgHtml = both[1];
            if (!cvHtml && !orgHtml) throw new Error("WEBTOON 搜索请求失败：请检查网络或代理后重试");
            const orgComics = orgHtml ? this.parseCards(orgHtml) : [];
            const cvComics = cvHtml ? this.parseCards(cvHtml) : [];
            const comics = [];
            const seen = {};
            const merged = orgComics.concat(cvComics);
            for (let i = 0; i < merged.length; i++) {
                const c = merged[i];
                if (!c || !c.id || seen[c.id]) continue;
                seen[c.id] = true;
                comics.push(c);
            }
            let maxPage = 1;
            const total = this.parseSearchCount(cvHtml);
            if (total > 0 && cvComics.length > 0) maxPage = Math.min(50, Math.max(1, Math.ceil(total / 30)));
            return { comics: comics, maxPage: maxPage };
        }
    };

    parseEpisodes(html) {
        const src = String(html || "");
        const list = [];
        const re = /<li[^>]*id="episode_(\d+)"[^>]*>[\s\S]*?<\/li>/g;
        let m;
        while ((m = re.exec(src)) !== null) {
            const block = m[0];
            const num = parseInt(m[1], 10);
            const hrefM = block.match(/<a[^>]*href="([^"]+)"[^>]*class="detail_list_link"/) ||
                block.match(/<a[^>]*class="detail_list_link"[^>]*href="([^"]+)"/);
            if (!hrefM) continue;
            let href = this.unescape(hrefM[1]);
            if (href.indexOf("//") === 0) href = "https:" + href;
            if (!/^https?:\/\//i.test(href)) href = this.baseUrl + (href.indexOf("/") === 0 ? "" : "/") + href;
            let title = "";
            const tm = block.match(/<span class="subj">\s*<span>([\s\S]*?)<\/span>/);
            if (tm) title = this.clean(tm[1]);
            const dm = block.match(/<span class="date">([^<]*)<\/span>/);
            const date = dm ? this.clean(dm[1]) : "";
            if (!title) title = "第" + m[1] + "话";
            list.push({ num: isNaN(num) ? 0 : num, href: href, title: title, date: date });
        }
        return list;
    }

    maxEpisodePage(html) {
        let maxPage = 1;
        const re = /\/list\?title_no=\d+&(?:amp;)?page=(\d+)/g;
        let m;
        while ((m = re.exec(String(html || ""))) !== null) {
            const n = parseInt(m[1], 10);
            if (!isNaN(n) && n > maxPage) maxPage = n;
        }
        return Math.min(maxPage, 100);
    }

    comic = {
        loadInfo: async (id) => {
            let raw = String(id || "").trim();
            if (!raw) throw new Error("WEBTOON：无效的漫画 ID");
            let url = this.absUrl(raw);
            url = url.replace(/([?&])page=\d+&?/i, "$1").replace(/[?&]$/, "");
            let html = await this.getHtml(url);

            let title = "";
            const tm = html.match(/<h1[^>]*class="subj"[^>]*>([\s\S]*?)<\/h1>/);
            if (tm) title = this.clean(tm[1]);
            if (!title) {
                const og = html.match(/<meta property="og:title" content="([^"]*)"/);
                if (og) title = this.clean(og[1]);
            }

            let cover = "";
            const ogImg = html.match(/<meta property="og:image" content="([^"]+)"/);
            if (ogImg) cover = this.unescape(ogImg[1]);
            if (!cover) {
                const th = html.match(/<span class="thmb">[\s\S]{0,300}?<img[^>]+src="([^"]+)"/);
                if (th) cover = this.unescape(th[1]);
            }

            let author = "";
            const am = html.match(/<div class="author_area">([\s\S]*?)<\/div>/);
            if (am) {
                author = this.clean(am[1].replace(/<button[\s\S]*?<\/button>/gi, " ").replace(/\s+/g, " "));
            }

            let genre = "";
            const gm = html.match(/<h2[^>]*class="genre[^"]*"[^>]*>([^<]+)<\/h2>/);
            if (gm) genre = this.clean(gm[1]);

            let desc = "";
            const dm = html.match(/<p class="summary">([\s\S]*?)<\/p>/);
            if (dm) desc = this.clean(dm[1]);
            if (!desc) {
                const ogDesc = html.match(/<meta property="og:description" content="([^"]*)"/);
                if (ogDesc) desc = this.clean(this.unescape(ogDesc[1]));
            }

            let day = "";
            const dayM = html.match(/<p class="day_info">([\s\S]*?)<\/p>/);
            if (dayM) day = this.clean(dayM[1]).replace(/^UP\s*/i, "").trim();
            let status = "连载中";
            if (/COMPLETE|COMPLETED|FINISH|ENDED/i.test(day)) status = "已完结";
            else if (/HIATUS/i.test(day)) status = "休刊中";

            const maxPage = this.maxEpisodePage(html);
            let eps = this.parseEpisodes(html);
            let latestDate = "";
            if (eps.length > 0 && eps[0].date) latestDate = eps[0].date;

            if (maxPage > 1) {
                let base = url;
                const pages = [];
                for (let p = 2; p <= maxPage; p++) pages.push(p);
                for (let i = 0; i < pages.length; i += 6) {
                    const chunk = pages.slice(i, i + 6);
                    const results = await Promise.all(chunk.map(async (p) => {
                        try {
                            const h = await this.getHtml(base + (base.indexOf("?") >= 0 ? "&" : "?") + "page=" + p);
                            return this.parseEpisodes(h);
                        } catch (e) {
                            return [];
                        }
                    }));
                    for (let j = 0; j < results.length; j++) eps = eps.concat(results[j]);
                }
            }

            const dedup = [];
            const seen = {};
            for (let i = 0; i < eps.length; i++) {
                const ep = eps[i];
                if (!ep.href || seen[ep.href]) continue;
                seen[ep.href] = true;
                dedup.push(ep);
            }
            dedup.sort((a, b) => a.num - b.num);

            const chapters = new Map();
            for (let i = 0; i < dedup.length; i++) {
                const ep = dedup[i];
                const path = ep.href.replace(this.baseUrl, "");
                chapters.set(path, ep.title);
            }
            if (dedup.length === 0) throw new Error("WEBTOON：未能解析到章节列表（该作品可能已下架或地区受限）");

            const tagMap = {};
            if (genre) tagMap["题材"] = [genre];
            if (status) tagMap["状态"] = [status];
            if (day) tagMap["更新"] = [day];
            if (author) tagMap["作者"] = [author];

            let updateTime = "";
            if (latestDate) {
                try {
                    const d = new Date(latestDate);
                    if (!isNaN(d.getTime())) updateTime = d.toISOString().slice(0, 10);
                } catch (e) {}
            }

            return new ComicDetails({
                title: title || "WEBTOON",
                cover: cover,
                description: desc,
                tags: tagMap,
                chapters: chapters,
                updateTime: updateTime,
                url: url
            });
        },

        loadEp: async (comicId, epId) => {
            let raw = String(epId || "").trim();
            if (!raw) throw new Error("WEBTOON：无效的章节 ID");
            let url = this.absUrl(raw);
            const html = await this.getHtml(url, url);
            const images = [];
            const seen = {};
            const re = /<img\b[^>]*>/g;
            let m;
            while ((m = re.exec(html)) !== null) {
                const tag = m[0];
                const cm = tag.match(/class="([^"]*)"/);
                if (!cm || !/(^|\s)_images(\s|$)/.test(cm[1])) continue;
                const um = tag.match(/data-url="([^"]+)"/) || tag.match(/src="([^"]+)"/);
                if (!um) continue;
                let u = this.unescape(um[1]).trim();
                if (u.indexOf("//") === 0) u = "https:" + u;
                if (!/^https?:\/\//i.test(u)) continue;
                if (seen[u]) continue;
                seen[u] = true;
                images.push(u);
            }
            if (images.length === 0) {
                throw new Error("WEBTOON：未能解析到章节图片（本章可能需要登录/抢先看解锁，或已下架）");
            }
            return { images: images };
        },

        onImageLoad: (url) => {
            return {
                url: url,
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                    "Referer": "https://www.webtoons.com/"
                }
            };
        },

        onThumbnailLoad: (url) => {
            return {
                url: url,
                headers: {
                    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
                    "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
                    "Referer": "https://www.webtoons.com/"
                }
            };
        },

        link: {
            domains: ["webtoons.com", "www.webtoons.com", "m.webtoons.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/webtoons\.com(\/[a-z]{2}(?:-[a-z]+)?\/[^?#]+\/list\?title_no=\d+)/i);
                return m ? m[1].replace(/&amp;/g, "&") : null;
            }
        }
    };
}
