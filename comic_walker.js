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

class ComicWalker extends ComicSource {
  name = "カドコミ";
  key = "comic_walker";
  version = "1.0.5";
  tags = ["S级", "日漫"];
  minAppVersion = "1.6.0";
  url = "https://yujunluo.github.io/venera-sources/comic_walker.js";

  api_key = "ytBrdQ2ZYdRQguqEusVLxQVUgakNnVht";

  latestVersion = "1.7.0";

  api_base = "https://mobileapp.comic-walker.com";

  settings = {
    show_paid_chapters: {
      title: "显示无法免费阅读的付费章节",
      type: "switch",
      default: false,
    },
  };

  _refreshPromise = null;
  _versionSynced = false;

  get baseApiHeaders() {
    return {
      "X-API-Environment-Key": this.api_key,
      "User-Agent": `BookWalkerApp/${this.latestVersion} (Android 13)`,
      "Content-Type": "application/json",
    };
  }

  get headers() {
    const headers = this.baseApiHeaders;
    const token = this.loadData("token");
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    return headers;
  }

  async syncLatestVersion(force = false) {
    if (this._versionSynced && !force) return this.latestVersion;
    try {
      const itunesApi =
        "https://itunes.apple.com/lookup?bundleId=jp.co.bookwalker.cwapp.ios&country=jp";
      const resp = await Network.get(itunesApi);
      if (resp.status === 200 && resp.body) {
        const parsed = JSON.parse(resp.body);
        const ver = parsed?.results?.[0]?.version || parsed?.version;
        if (typeof ver === "string" && /^\d+\.\d+(?:\.\d+)*$/.test(ver.trim())) {
          this.latestVersion = ver.trim();
          this._versionSynced = true;
        }
      }
    } catch (_) {
      // Fall back to built-in latestVersion if Apple lookup is unreachable.
    }
    return this.latestVersion;
  }

  async refreshToken() {
    if (this._refreshPromise) {
      return this._refreshPromise;
    }
    this._refreshPromise = (async () => {
      let resp = await Network.post(
        `${this.api_base}/v1/users`,
        this.baseApiHeaders,
        "{}",
      );
      if (resp.status !== 200 && resp.body) {
        let errJson = null;
        try {
          errJson = JSON.parse(resp.body);
        } catch (_) {}
        if (errJson?.code === "upgrade_required") {
          await this.syncLatestVersion(true);
          resp = await Network.post(
            `${this.api_base}/v1/users`,
            this.baseApiHeaders,
            "{}",
          );
        }
      }
      if (resp.status !== 200) {
        throw new Error(__wbHttpErr(resp, "カドコミ匿名访问令牌获取失败"));
      }
      const data = JSON.parse(resp.body);
      const accessToken = data?.resources?.access_token;
      if (!accessToken) {
        throw new Error("カドコミ匿名鉴权失败：源站未返回有效访问令牌（该站无需登录账号），请稍后重试");
      }
      this.saveData("token", accessToken);
      return accessToken;
    })();

    try {
      return await this._refreshPromise;
    } finally {
      this._refreshPromise = null;
    }
  }

  async _sendOnce(url, headers, method, data) {
    const payload =
      data !== undefined && data !== null && typeof data !== "string"
        ? JSON.stringify(data)
        : data;
    if (method === "GET") {
      return await Network.get(url, headers);
    }
    if (method === "POST") {
      return await Network.post(url, headers, payload ?? "{}");
    }
    throw new Error(`不支持的请求方式：${method}`);
  }

  async request(url, _headers, method = "GET", data) {
    if (!this.loadData("token")) {
      await this.refreshToken();
    }
    let raw = await this._sendOnce(url, this.headers, method, data);
    if (raw.status === 204) {
      return raw;
    }

    let parsed = null;
    try {
      parsed = raw.body ? JSON.parse(raw.body) : {};
    } catch (_) {
      throw new Error(__wbHttpErr(raw));
    }

    if (parsed?.code === "upgrade_required") {
      await this.syncLatestVersion(true);
      await this.refreshToken();
      raw = await this._sendOnce(url, this.headers, method, data);
      if (raw.status === 204) return raw;
      parsed = JSON.parse(raw.body);
    } else if (
      raw.status === 401 ||
      parsed?.code === "unauthorized" ||
      parsed?.code === "invalid_token" ||
      parsed?.code === "token_expired" ||
      parsed?.code === "free_daily_reward_quota_exceeded"
    ) {
      await this.refreshToken();
      raw = await this._sendOnce(url, this.headers, method, data);
      if (raw.status === 204) return raw;
      parsed = JSON.parse(raw.body);
    }

    if (raw.status >= 400) {
      throw new Error(__wbHttpErr(raw, parsed?.message || parsed?.code));
    }
    return parsed;
  }

  async init() {
    await this.syncLatestVersion();
    try {
      await this.refreshToken();
    } catch (_) {
      // Defer failure until an actual request needs authentication.
    }
  }

  explore = [
    {
      title: "カドコミ",
      type: "singlePageWithMultiPart",
      load: async () => {
        const res = await this.request(
          `${this.api_base}/v2/screens/home`,
          this.headers,
        );
        const resources = res?.resources || {};
        const result = {};

        const mapComicItem = (item) =>
          new Comic({
            id: item.id || item.comic_id,
            title: item.title || "",
            cover:
              item.thumbnail_1x1 ||
              item.thumbnail_16x9 ||
              item.image_url ||
              "",
            tags: item.comic_labels?.map((l) => l.name) || [],
          });

        if (Array.isArray(resources.new_arrival_comics) && resources.new_arrival_comics.length) {
          result["今日の更新"] = resources.new_arrival_comics.map(mapComicItem);
        }
        if (Array.isArray(resources.trend_comics) && resources.trend_comics.length) {
          result["急上昇ランキング"] = resources.trend_comics.map(mapComicItem);
        }
        if (Array.isArray(resources.attention_comics) && resources.attention_comics.length) {
          result["注目作品"] = resources.attention_comics.map(mapComicItem);
        }
        if (Array.isArray(resources.kadocomi_original_comics) && resources.kadocomi_original_comics.length) {
          result["カドコミオリジナル"] = resources.kadocomi_original_comics.map(mapComicItem);
        }
        if (Array.isArray(resources.new_serialization_comics) && resources.new_serialization_comics.length) {
          result["新連載"] = resources.new_serialization_comics.map(mapComicItem);
        }
        if (Array.isArray(resources.pickup_comics)) {
          for (const pickup of resources.pickup_comics) {
            if (pickup?.name && Array.isArray(pickup.comics) && pickup.comics.length) {
              result[pickup.name] = pickup.comics.map(mapComicItem);
            }
          }
        }

        return result;
      },
    },
  ];

  search = {
    load: async (keyword, _, page) => {
      const p = page || 1;
      const res = await this.request(
        `${this.api_base}/v1/search/comics?keyword=${encodeURIComponent(
          keyword || "",
        )}&limit=20&offset=${(p - 1) * 20}`,
        this.headers,
      );

      const list = Array.isArray(res?.resources) ? res.resources : [];
      const comics = list.map(
        (item) =>
          new Comic({
            id: item.id,
            title: item.title,
            cover: item.thumbnail_1x1 || item.thumbnail_16x9 || "",
            tags: [
              ...(item.authors?.map((a) => a.name) || []),
              ...(item.comic_labels?.map((l) => l.name) || []),
            ],
          }),
      );
      const hasNextPage = list.length === 20;

      return {
        comics,
        maxPage: hasNextPage ? p + 1 : p,
        endCursor: null,
      };
    },
  };

  comic = {
    loadInfo: async (id) => {
      const res = await this.request(
        `${this.api_base}/v2/screens/comics/${id}`,
        this.headers,
      );
      const detail = res.resources.detail;

      const totalCount = res.resources.episode_total_count || 0;
      let episodes = { resources: [] };
      for (let offset = 0; offset < totalCount; offset += 100) {
        const chunk = await this.request(
          `${this.api_base}/v1/comics/${id}/episodes?offset=${offset}&limit=100&sort=asc`,
          this.headers,
        );
        episodes.resources.push(...(chunk.resources || []));
      }

      const tags = new Map();

      if (detail.authors) {
        detail.authors.forEach((a) => {
          if (!tags.has(a.role)) tags.set(a.role, []);
          tags.get(a.role).push(a.name);
        });
      }

      if (detail.comic_labels) {
        detail.comic_labels.forEach((l) => {
          if (!tags.has("Labels")) tags.set("Labels", []);
          tags.get("Labels").push(l.name);
        });
      }

      if (detail.tags) {
        detail.tags.forEach((t) => {
          if (!tags.has(t.type)) tags.set(t.type, []);
          tags.get(t.type).push(t.name);
        });
      }

      const showPaid = !!this.loadSetting("show_paid_chapters");
      const freeChapters = new Map();
      const allChapters = new Map();
      for (const ep of episodes.resources) {
        const plans = (ep.plans || []).filter(
          (plan) => plan.type !== "paid" && plan.type !== "daily_video_free",
        );
        const canRent = Array.isArray(plans) && plans.length > 0;
        const title = canRent ? ep.title : `❌ ${ep.title}`;
        allChapters.set(ep.id, title);
        if (canRent) {
          freeChapters.set(ep.id, ep.title);
        }
      }
      const chapters =
        showPaid || freeChapters.size === 0 ? allChapters : freeChapters;

      return new ComicDetails({
        title: detail.title,
        subtitle: detail.authors?.map((a) => a.name).join("・") || "",
        cover: detail.thumbnail_1x1 || "",
        description: detail.story?.replace(/<br\s*\/?>/gi, "\n") || "",
        tags,
        chapters,
        updateTime: detail.next_update_at,
        url: detail.share_url,
        maxPage: totalCount,
      });
    },

    loadEp: async (comicId, epId) => {
      let detail = await this.request(
        `${this.api_base}/v1/episodes/${epId}`,
        this.headers,
      );
      const plans = (detail.plans || []).filter(
        (plan) => plan.type !== "paid" && plan.type !== "daily_video_free",
      );
      if (!Array.isArray(plans) || plans.length === 0) {
        throw new Error("该章节为付费或广告解锁专属章节，匿名模式无法阅读");
      }
      const freePlan = plans.find(
        (plan) => plan.type === "free" || plan.type === "limited_time_free",
      );
      if (!freePlan) {
        const plan =
          plans.find((p) => p.type === "first_time_free") ||
          plans.find((p) => p.type === "daily_reward") ||
          plans[0];
        await this.request(
          `${this.api_base}/v1/users/me/rental_episodes`,
          this.headers,
          "POST",
          { episode_id: epId, reading_method: plan.type },
        );
      }
      let res = await this.request(
        `${this.api_base}/v1/screens/comics/${comicId}/episodes/${epId}/viewer`,
        this.headers,
      );
      const manuscripts = res?.resources?.manuscripts || [];
      return {
        images: manuscripts.map((m) =>
          m.drm_hash
            ? `${m.drm_image_url}${m.drm_image_url.includes("?") ? "&" : "?"}drm_hash=${encodeURIComponent(m.drm_hash)}`
            : m.drm_image_url,
        ),
      };
    },

    onImageLoad: (url) => {
      let drm_hash = null;
      let cleanUrl = url;
      const drmHashMatch = url.match(/[?&]drm_hash=([^&]+)/);
      if (drmHashMatch) {
        drm_hash = decodeURIComponent(drmHashMatch[1]);
        cleanUrl = url
          .replace(/([?&])drm_hash=[^&]+(&)?/, (match, p1, p2) => (p2 ? p1 : ""))
          .replace(/[?&]$/, "");
      }
      cleanUrl = cleanUrl
        .replace(/([?&])weight=[^&]+(&)?/, (match, p1, p2) => (p2 ? p1 : ""))
        .replace(/[?&]$/, "");
      cleanUrl = cleanUrl
        .replace(/([?&])height=[^&]+(&)?/, (match, p1, p2) => (p2 ? p1 : ""))
        .replace(/[?&]$/, "");

      const cdnHeaders = {
        "User-Agent": `BookWalkerApp/${this.latestVersion} (Android 13)`,
      };
      if (!drm_hash) {
        return {
          url: cleanUrl,
          headers: cdnHeaders,
        };
      }

      if (drm_hash.length < 2) {
        throw new Error("章节图片解密失败：加密参数（drm_hash）长度无效");
      }
      const version = drm_hash.slice(0, 2);
      if (version !== "01") {
        throw new Error("章节图片解密失败：暂不支持的加密版本（" + version + "）");
      }
      const key_part = drm_hash.slice(2);
      if (key_part.length < 16) {
        throw new Error("章节图片解密失败：密钥片段长度无效");
      }
      const keyArray = [];
      for (let i = 0; i < 8; i++) {
        keyArray.push(parseInt(key_part.slice(i * 2, i * 2 + 2), 16));
      }

      const keyJson = JSON.stringify(keyArray);
      return {
        url: cleanUrl,
        headers: cdnHeaders,
        onResponse: async (buffer) => {
          return await compute(
            `(buf) => {
              const keys = ${keyJson};
              const view = ArrayBuffer.isView(buf)
                ? new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)
                : new Uint8Array(buf);
              for (let i = 0; i < view.length; i++) {
                view[i] ^= keys[i & 7];
              }
              return view.buffer;
            }`,
            buffer,
          );
        },
      };
    },

    onClickTag: (namespace, tag) => {
      if (
        namespace === "漫画" || namespace === "原作" ||
        namespace === "キャラクター原案" || namespace === "著者"
      ) {
        return {
          action: "search",
          keyword: tag,
          param: null,
        };
      }
      throw "未支持此类Tag检索";
    },
  };
}
