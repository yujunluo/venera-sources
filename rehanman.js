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

class Rehanman extends ComicSource {
    name = "Rehanman";

    key = "rehanman";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["A级", "18+", "中文", "直连"];

    url = "https://yujunluo.github.io/venera-sources/rehanman.js";

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

    baseUrl = "https://rehanman.com";

    apiUrl = "https://api.rehanman.com/manga-graphql";

    cdnUrl = "https://img.rehanman.com/uploads/data/china18sky";

    apiHeaders() {
        return {
            "User-Agent": this.UA,
            "Content-Type": "application/json",
            "Accept": "application/json",
            "Origin": this.baseUrl,
            "Referer": this.baseUrl + "/"
        };
    }

    async gql(query, variables) {
        const res = await Network.post(this.apiUrl, this.apiHeaders(), { query: query, variables: variables });
        if (res.status !== 200) throw __wbHttpErr(res);
        let j;
        try {
            j = JSON.parse(res.body || "{}");
        } catch (e) {
            throw new Error("Rehanman：接口返回不是有效 JSON");
        }
        if (j.errors && j.errors.length > 0) {
            throw new Error("Rehanman：接口错误 - " + String(j.errors[0].message || "").slice(0, 80));
        }
        return j.data || {};
    }

    async getEntries(page, type, key, genre) {
        const q = "query ($inputs: InputEntries) { entries(inputs: $inputs) { docs { title title_normalized thumbnail } totalPages } }";
        const inputs = {
            type: type,
            key: key || null,
            genre: genre || null,
            genres: genre ? [genre] : null,
            page: page,
            limit: 30,
            adult: true,
            is_hide: false
        };
        const data = await this.gql(q, { inputs: inputs });
        const ent = data.entries || {};
        const docs = Array.isArray(ent.docs) ? ent.docs : [];
        const comics = [];
        for (const d of docs) {
            if (!d || !d.title_normalized) continue;
            comics.push(new Comic({
                id: String(d.title_normalized),
                title: String(d.title || "").trim(),
                cover: this.cdnUrl + "/" + String(d.thumbnail || (d.title_normalized + "/thumbnail.jpg"))
            }));
        }
        const totalPages = Number(ent.totalPages) || page;
        return { comics: comics, maxPage: page < totalPages ? page + 1 : page };
    }

    explore = [
        {
            title: "最新更新",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                return await this.getEntries(p, "new");
            }
        },
        {
            title: "恋爱",
            type: "multiPageComicList",
            load: async (page) => {
                const p = Math.max(1, Number(page) || 1);
                return await this.getEntries(p, "genres", null, "恋爱");
            }
        }
    ];

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim();
            if (!kw) return { comics: [], maxPage: 1 };
            const p = Math.max(1, Number(page) || 1);
            return await this.getEntries(p, "search", kw);
        }
    };

    comic = {
        loadInfo: async (id) => {
            let key = String(id || "").trim();
            const m = key.match(/\/webtoon\/([^\/?#]+)/);
            if (m) key = decodeURIComponent(m[1]);
            if (!key) throw new Error("Rehanman：无效的漫画 ID");
            const q = "query ($inputs: InputEntries) { entry(inputs: $inputs) { title title_normalized thumbnail description status modified_date authors { name } genres { name } entries_setting { premium } entries_data { volume_name chapters { name index } } } }";
            const data = await this.gql(q, { inputs: { title_normalized: key } });
            const e = data.entry;
            if (!e) throw new Error("Rehanman：漫画不存在或已下架");
            const title = String(e.title || "").trim();
            const cover = e.thumbnail ? (this.cdnUrl + "/" + String(e.thumbnail)) : "";
            if (!cover) throw new Error("Rehanman：未能解析到封面图");

            const ed = e.entries_data || {};
            const vol = String(ed.volume_name || "00");
            const rawChs = Array.isArray(ed.chapters) ? ed.chapters : [];
            if (rawChs.length === 0) throw new Error("Rehanman：未能解析到章节列表");
            const premium = Array.isArray(e.entries_setting) && e.entries_setting[0] && e.entries_setting[0].premium === true;
            const chapters = new Map();
            const sorted = rawChs.slice().sort((a, b) => Number(b.index) - Number(a.index));
            for (const c of sorted) {
                const idx = Number(c.index);
                const name = String(c.name || "").trim();
                if (!name || isNaN(idx)) continue;
                const locked = premium && idx >= 2;
                const path = "/webtoon/" + key + "/" + vol + "/ch-" + (idx + 1);
                chapters.set(path, (locked ? "🔒 " : "") + name);
            }
            if (chapters.size === 0) throw new Error("Rehanman：未能解析到章节列表");

            const tags = {};
            const author = Array.isArray(e.authors) ? e.authors.map((x) => String(x.name || "").trim()).filter(Boolean).join(" / ") : "";
            if (author) tags["作者"] = [author];
            const genres = Array.isArray(e.genres) ? e.genres.map((x) => String(x.name || "").trim()).filter(Boolean) : [];
            if (genres.length > 0) tags["类型"] = genres;

            let status = "";
            if (e.status === "on-going") status = "连载中";
            else if (e.status === "completed") status = "已完结";
            else if (e.status) status = String(e.status);

            const parts = [];
            if (status) parts.push("状态: " + status);
            if (e.description) parts.push(String(e.description).trim());
            if (premium) parts.push("提示：本作部分章节为会员章节，未解锁章节无法加载图片。");
            return new ComicDetails({
                title: title,
                cover: cover,
                description: parts.join("\n"),
                tags: tags,
                chapters: chapters,
                updateTime: e.modified_date ? String(e.modified_date) : undefined,
                url: this.baseUrl + "/webtoon/" + key
            });
        },

        loadEp: async (comicId, epId) => {
            const path = String(epId || "");
            const m = path.match(/\/webtoon\/([^\/?#]+)\/([^\/]+)\/ch-(\d+)/);
            if (!m) throw new Error("Rehanman：无效的章节地址");
            const key = m[1];
            const chNum = parseInt(m[3], 10);
            const index = chNum - 1;
            const q = "query ($inputs: InputEntries) { entry(inputs: $inputs) { entries_data { chapters { name index images } } } }";
            const data = await this.gql(q, { inputs: { title_normalized: key } });
            const e = data.entry;
            const ed = e && e.entries_data;
            const chapters = ed && Array.isArray(ed.chapters) ? ed.chapters : [];
            let target = chapters.find((c) => Number(c.index) === index);
            if (!target) throw new Error("Rehanman：未找到该章节");
            const raw = Array.isArray(target.images) ? target.images : [];
            if (raw.length === 0) throw new Error("Rehanman：该章节没有可读图片（可能是会员或付费章节）");
            const images = raw.map((p) => this.cdnUrl + "/" + String(p).replace(/^\/+/, "")).filter((u) => /^https?:\/\//i.test(u));
            if (images.length === 0) throw new Error("Rehanman：未能解析到章节图片");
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
                    "User-Agent": this.UA
                }
            };
        },

        link: {
            domains: ["rehanman.com", "www.rehanman.com"],
            linkToId: (url) => {
                const m = String(url || "").match(/rehanman\.com\/webtoon\/([^\/?#]+)/i);
                return m ? m[1] : null;
            }
        }
    };
}
