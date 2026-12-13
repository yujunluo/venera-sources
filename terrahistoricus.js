/**
 * 泰拉记事社 (comic.hypergryph.com) Venera 漫画源
 * 版本: 1.0.0
 * 鹰角网络官方漫画站，涵盖《明日方舟·泰拉记事社》与《明日方舟：终末地·塔卫二记事社》全量官方超清漫画。
 * 支持发现、专题分类、本地全量关键词搜索、详情与逐页签名原图并发解析及过期重签回退。
 * 免登录直连，严禁配置假登录项。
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

class TerraHistoricus extends ComicSource {
    name = "泰拉记事社";

    key = "terrahistoricus";

    version = "1.0.1";

    minAppVersion = "1.4.0";

    tags = ["S级", "国漫", "直连"];

    url = "https://yujunluo.github.io/venera-sources/terrahistoricus.js";

    HOST = "https://comic.hypergryph.com";

    TOPIC_KEYS = ["terra-historicus", "talos-ii-historicus"];

    EPISODE_TYPES = ["", "正篇", "番外", "贺图", "公告"];

    UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";

    // 记录图片 URL 对应的页码接口，便于签名过期时 onLoadFailed 自动刷新
    _pageApiMap = new Map();

    headers(referer) {
        return {
            "User-Agent": this.UA,
            "Accept": "application/json, text/plain, */*",
            "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
            "Referer": referer || (this.HOST + "/"),
        };
    }

    fixUrl(u) {
        const s = String(u == null ? "" : u).trim();
        if (!s) return "";
        if (/^https?:\/\//i.test(s)) return s;
        if (s.startsWith("//")) return "https:" + s;
        if (s.startsWith("/")) return this.HOST + s;
        return this.HOST + "/" + s;
    }

    cleanId(val) {
        const s = String(val == null ? "" : val).trim();
        const seg = s.replace(/\/+$/, "").split("/").pop() || s;
        if (!seg) throw new Error("无效的泰拉记事社 ID: " + s);
        return seg;
    }

    formatTimestamp(sec) {
        const n = Number(sec || 0);
        if (!Number.isFinite(n) || n <= 0) return "";
        const d = new Date(n * 1000);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return `${y}-${m}-${day}`;
    }

    async fetchApi(path) {
        const full = /^https?:\/\//i.test(path) ? path : (this.HOST + path);
        const res = await Network.get(full, this.headers(this.HOST + "/"));
        if (res.status !== 200) throw new Error(__wbHttpErr(res));
        let json;
        try {
            json = JSON.parse(res.body);
        } catch (e) {
            throw new Error("泰拉记事社接口返回非 JSON 数据，请稍后重试");
        }
        if (json == null || json.data === undefined) {
            throw new Error("泰拉记事社接口响应结构异常");
        }
        return json.data;
    }

    toComic(item, topicName) {
        if (!item || typeof item !== "object") return null;
        const cid = String(item.cid || item.comicCid || "").trim();
        const title = String(item.title || "").trim();
        const cover = this.fixUrl(item.cover || item.coverUrl || "");
        if (!cid || !title || !cover) return null;

        const authors = Array.isArray(item.authors)
            ? item.authors.map(a => String(a || "").trim()).filter(Boolean)
            : [];
        const tags = [];
        if (item.type === 2) tags.push("相簿");
        else if (item.type === 3) tags.push("四格");
        if (Array.isArray(item.keywords)) {
            for (const kw of item.keywords) {
                for (const piece of String(kw || "").split(/[，,]/)) {
                    const t = piece.trim();
                    if (t && !tags.includes(t)) tags.push(t);
                }
            }
        }
        if (topicName && !tags.includes(topicName)) tags.push(topicName);

        const sub = String(item.subtitle || "").trim();
        const intro = String(item.introduction || "").trim();
        const desc = sub && intro ? `「${sub}」 ${intro}` : (intro || sub);

        return new Comic({
            id: cid,
            title,
            subTitle: authors.join("、") || sub || (topicName || ""),
            cover,
            tags,
            description: desc,
        });
    }

    async fetchAllComics() {
        const [terraList, talosList] = await Promise.all([
            this.fetchApi("/api/comic?topicKey=terra-historicus"),
            this.fetchApi("/api/comic?topicKey=talos-ii-historicus").catch(() => []),
        ]);
        const terra = (Array.isArray(terraList) ? terraList : [])
            .map(it => ({ raw: it, comic: this.toComic(it, "明日方舟") }))
            .filter(x => x.comic);
        const talos = (Array.isArray(talosList) ? talosList : [])
            .map(it => ({ raw: it, comic: this.toComic(it, "终末地") }))
            .filter(x => x.comic);
        return { terra, talos, all: [...terra, ...talos] };
    }

    explore = [
        {
            title: "泰拉记事社",
            type: "singlePageWithMultiPart",
            load: async () => {
                const { terra, talos } = await this.fetchAllComics();
                const updatesRaw = await this.fetchApi("/api/recentUpdate?topicKey=terra-historicus").catch(() => []);
                // 该接口按「章节更新」返回，同一本漫画会连续出现多次（comicCid 相同），按漫画去重
                const seenCid = new Set();
                const updates = (Array.isArray(updatesRaw) ? updatesRaw : [])
                    .map(it => this.toComic(it, "最近更新"))
                    .filter(c => {
                        if (!c) return false;
                        if (seenCid.has(c.id)) return false;
                        seenCid.add(c.id);
                        return true;
                    });

                const parts = {};
                if (updates.length) parts["最近更新"] = updates;
                if (terra.length) parts["明日方舟·泰拉记事社"] = terra.map(x => x.comic);
                if (talos.length) parts["终末地·塔卫二记事社"] = talos.map(x => x.comic);
                return parts;
            },
        },
    ];

    category = {
        title: "泰拉记事社",
        parts: [
            {
                name: "官方专题",
                type: "fixed",
                itemType: "category",
                categories: [
                    "全部",
                    "明日方舟·泰拉记事社",
                    "终末地·塔卫二记事社",
                ],
                categoryParams: [
                    "all",
                    "terra-historicus",
                    "talos-ii-historicus",
                ],
            },
        ],
        enableRankingPage: false,
    };

    categoryComics = {
        load: async (category, param, options, page) => {
            const key = param || "all";
            if (key === "terra-historicus" || key === "talos-ii-historicus") {
                const label = key === "terra-historicus" ? "明日方舟" : "终末地";
                const raw = await this.fetchApi(`/api/comic?topicKey=${encodeURIComponent(key)}`);
                const comics = (Array.isArray(raw) ? raw : [])
                    .map(it => this.toComic(it, label))
                    .filter(Boolean);
                return { comics, maxPage: 1 };
            }
            const { all } = await this.fetchAllComics();
            const seen = new Set();
            const comics = [];
            for (const item of all) {
                if (!seen.has(item.comic.id)) {
                    seen.add(item.comic.id);
                    comics.push(item.comic);
                }
            }
            return { comics, maxPage: 1 };
        },
        optionList: [],
    };

    search = {
        load: async (keyword, options, page) => {
            const kw = String(keyword || "").trim().toLowerCase();
            if (!kw) return { comics: [], maxPage: 1 };
            const { all } = await this.fetchAllComics();
            const seen = new Set();
            const matched = [];
            for (const { raw, comic } of all) {
                if (seen.has(comic.id)) continue;
                const haystack = [
                    comic.id,
                    comic.title,
                    comic.subTitle,
                    comic.description,
                    ...(comic.tags || []),
                    ...(Array.isArray(raw.keywords) ? raw.keywords : []),
                    "明日方舟",
                    "泰拉记事社",
                    "鹰角",
                    "arknights",
                ].join(" ").toLowerCase();
                if (haystack.includes(kw)) {
                    seen.add(comic.id);
                    matched.push(comic);
                }
            }
            return { comics: matched, maxPage: 1 };
        },
        optionList: [],
    };

    comic = {
        loadInfo: async (id) => {
            const cid = this.cleanId(id);
            const detail = await this.fetchApi(`/api/comic/${encodeURIComponent(cid)}`);
            const title = String(detail.title || "").trim();
            if (!title) throw new Error("未获取到漫画标题");
            const cover = this.fixUrl(detail.cover);
            if (!cover) throw new Error("未获取到漫画封面");

            const authors = Array.isArray(detail.authors)
                ? detail.authors.map(a => String(a || "").trim()).filter(Boolean)
                : [];
            const genres = [];
            if (detail.type === 2) genres.push("相簿");
            else if (detail.type === 3) genres.push("四格");
            else genres.push("正篇");
            if (Array.isArray(detail.keywords)) {
                for (const kw of detail.keywords) {
                    for (const piece of String(kw || "").split(/[，,]/)) {
                        const t = piece.trim();
                        if (t && !genres.includes(t)) genres.push(t);
                    }
                }
            }

            const tags = {};
            if (authors.length) tags["作者"] = authors;
            if (genres.length) tags["标签"] = genres;

            const sub = String(detail.subtitle || "").trim();
            const intro = String(detail.introduction || "").trim();
            const description = sub && intro ? `「${sub}」\n${intro}` : (intro || sub);

            const eps = Array.isArray(detail.episodes) ? detail.episodes : [];
            if (eps.length === 0) {
                throw new Error("该作品暂无可用章节");
            }

            // 官方接口默认最新章节在前，反转为最早 → 最新正序阅读顺序
            const chapters = new Map();
            for (let i = eps.length - 1; i >= 0; i--) {
                const ep = eps[i];
                if (!ep || !ep.cid) continue;
                const eid = String(ep.cid);
                const epType = Number(ep.type || 1);
                const epTitle = String(ep.title || "").trim();
                const shortTitle = String(ep.shortTitle || "").trim();
                let label;
                if (epType !== 1 && this.EPISODE_TYPES[epType]) {
                    label = `${this.EPISODE_TYPES[epType]} ${epTitle}`.trim();
                } else if (shortTitle) {
                    label = `${shortTitle} ${epTitle}`.trim();
                } else {
                    label = epTitle || `第${eps.length - i}话`;
                }
                if (!chapters.has(eid)) {
                    chapters.set(eid, label);
                }
            }

            if (chapters.size === 0) {
                throw new Error("该作品暂无可用章节");
            }

            return new ComicDetails({
                title,
                subTitle: authors.join("、") || sub,
                cover,
                description,
                tags,
                chapters,
                updateTime: this.formatTimestamp(detail.updateTime),
                url: `${this.HOST}/terra-historicus/comic/${cid}`,
            });
        },

        loadEp: async (comicId, epId) => {
            const cid = this.cleanId(comicId);
            const eid = this.cleanId(epId);
            const epPath = `/api/comic/${encodeURIComponent(cid)}/episode/${encodeURIComponent(eid)}`;
            const epData = await this.fetchApi(epPath);
            const pageInfos = Array.isArray(epData.pageInfos) ? epData.pageInfos : [];
            const totalPages = pageInfos.length;
            if (totalPages === 0) {
                throw new Error("原站章节页数为 0");
            }

            const images = new Array(totalPages);
            const batchSize = 8;
            for (let start = 0; start < totalPages; start += batchSize) {
                const end = Math.min(start + batchSize, totalPages);
                const tasks = [];
                for (let idx = start; idx < end; idx++) {
                    const pageNum = idx + 1;
                    const pageApi = `${epPath}/page?pageNum=${pageNum}`;
                    tasks.push(
                        this.fetchApi(pageApi).then(pData => {
                            const imgUrl = this.fixUrl(pData?.url);
                            if (!imgUrl) throw new Error(`第 ${pageNum} 页图片地址为空`);
                            this._pageApiMap.set(imgUrl, pageApi);
                            images[idx] = imgUrl;
                        })
                    );
                }
                await Promise.all(tasks);
            }

            return { images: images.filter(Boolean) };
        },

        onImageLoad: (url, comicId, epId) => {
            const clean = this.fixUrl(url);
            const pageApi = this._pageApiMap.get(clean);
            const baseHeaders = {
                "User-Agent": this.UA,
                "Referer": this.HOST + "/",
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            };
            const cfg = {
                url: clean,
                headers: baseHeaders,
            };
            if (pageApi) {
                cfg.onLoadFailed = async () => {
                    const sep = pageApi.includes("?") ? "&" : "?";
                    const fresh = await this.fetchApi(`${pageApi}${sep}_=${Date.now()}`);
                    const freshUrl = this.fixUrl(fresh?.url);
                    if (!freshUrl) throw new Error("重新获取签名图片地址失败");
                    this._pageApiMap.set(freshUrl, pageApi);
                    return {
                        url: freshUrl,
                        headers: baseHeaders,
                    };
                };
            }
            return cfg;
        },

        onThumbnailLoad: (url) => ({
            url: this.fixUrl(url),
            headers: {
                "User-Agent": this.UA,
                "Referer": this.HOST + "/",
                "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
            },
        }),
    };
}
