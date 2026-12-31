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
        return "需要登录账号：该内容或功能需登录源站账号后才能访问（HTTP 401）" + suffix;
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

class JM extends ComicSource {
    // Note: The fields which are marked as [Optional] should be removed if not used

    // name of the source
    name = "禁漫天堂"

    // unique id of the source
    key = "jm"

    version = "1.4.7"

    tags = ["S级", "18+", "中文"]

    minAppVersion = "1.5.0"

    static jmVersion = "2.0.16"

    static jmPkgName = "com.example.app"

    // update url
    url = "https://yujunluo.github.io/venera-sources/jm.js"

    dailyCheckInInProgress = false

    static fallbackServers = [
        "www.cdnutc.club",
        "www.cdnutc.cc",
        "www.cdngwc.net",
        "www.cdngwc.club",
        "www.cdnutc.me",
    ];

    static apiDomains = [...JM.fallbackServers];

    static imageUrl = "https://cdn-msp.jmapiproxy1.cc"

    static ua = "Mozilla/5.0 (Linux; Android 10; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36"

    get ua() {
        return JM.ua;
    }

    get baseUrl() {
        const domains = (Array.isArray(JM.apiDomains) && JM.apiDomains.length > 0)
            ? JM.apiDomains
            : JM.fallbackServers;
        let index = (parseInt(this.loadSetting('apiDomain')) || 1) - 1;
        if (index < 0 || index >= domains.length) index = 0;
        return `https://${domains[index]}`;
    }

    get imageUrl() {
        return JM.imageUrl
    }

    overwriteApiDomains(domains) {
        if (domains && domains.length != 0) {
            JM.apiDomains = domains
            try { this.saveData("cachedApiDomains", domains) } catch (_) {}
        }
    }

    overwriteImgUrl(url) {
        if (url && url.length != 0) {
            JM.imageUrl = url
            try { this.saveData("cachedImgUrl", url) } catch (_) {}
        }
    }

    isNum(str) {
        return /^\d+$/.test(str)
    }

    get baseHeaders() {
        return {
            "Accept": "*/*",
            "Accept-Encoding": "gzip, deflate, br, zstd",
            "Accept-Language": "zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7",
            "Connection": "keep-alive",
            "Origin": "https://localhost",
            "Referer": "https://localhost/",
            "Sec-Fetch-Dest": "empty",
            "Sec-Fetch-Mode": "cors",
            "Sec-Fetch-Site": "cross-site",
            "X-Requested-With": JM.jmPkgName,
        }
    }

    getApiHeaders(time) {
        if (this.loadSetting("dailyCheckInTask")) {
            this.dailyCheckIn(true)
        }
        const jmAuthKey = "18comicAPPContent"
        let token = Convert.md5(Convert.encodeUtf8(`${time}${jmAuthKey}`))

        return {
            ...this.baseHeaders,
            "Authorization": "Bearer",
            "Sec-Fetch-Storage-Access": "active",
            "token": Convert.hexEncode(token),
            "tokenparam": `${time},${JM.jmVersion}`,
            "User-Agent": this.ua,
        }
    }

    getImgHeaders() {
        return {
            "Accept": "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
            "Accept-Encoding": "gzip, deflate, br, zstd",
            "Accept-Language": "zh-CN,zh;q=0.9,en-US;q=0.8,en;q=0.7",
            "Connection": "keep-alive",
            "Referer": "https://localhost/",
            "Sec-Fetch-Dest": "image",
            "Sec-Fetch-Mode": "no-cors",
            "Sec-Fetch-Site": "cross-site",
            "Sec-Fetch-Storage-Access": "active",
            "User-Agent": this.ua,
            "X-Requested-With": JM.jmPkgName,
        }
    }

    getCoverUrl(id) {
        return `${this.imageUrl}/media/albums/${id}_3x4.jpg`
    }

    getImageUrl(id, imageName) {
        return `${this.imageUrl}/media/photos/${id}/${imageName}`
    }

    getAvatarUrl(imageName) {
        return `${this.imageUrl}/media/users/${imageName}`
    }

    async init() {
        try {
            const cachedDomains = this.loadData("cachedApiDomains")
            if (Array.isArray(cachedDomains) && cachedDomains.length > 0) {
                JM.apiDomains = cachedDomains
            }
            const cachedImg = this.loadData("cachedImgUrl")
            if (typeof cachedImg === "string" && cachedImg.startsWith("http")) {
                JM.imageUrl = cachedImg
            }
        } catch (_) {}
        if (this.loadSetting('refreshDomainsOnStart')) await this.refreshApiDomains(false)
        try {
            await this.refreshImgUrl(false)
        } catch (_) {}
    }

    /**
     *
     * @param showConfirmDialog {boolean}
     */
    async refreshApiDomains(showConfirmDialog) {
        let url = "https://rup4a04-c02.tos-cn-hongkong.bytepluses.com/newsvr-2025.txt"
        let domainSecret = "diosfjckwpqpdfjkvnqQjsik"
        let title = ""
        let message = ""
        let servers = []
        let domains = []
        let res = null;
        try {
            res = await fetch(url, { headers: this.baseHeaders });
        } catch (error) {
            res = null;
        }
        if (res && res.status === 200) {
            let data = this.convertData(await res.text(), domainSecret)
            let json = JSON.parse(data)
            if (json["Server"]) {
                title = "Update Success"
                message = "\n"
                servers = json["Server"].slice(0, 4)
            }
        }
        if (servers.length === 0) {
            title = "Update Failed"
            message = `Using built-in domains:\n\n`
            servers = JM.fallbackServers
        }
        for (let i = 0; i < servers.length; i++) {
            message = message + `線路${i + 1}:  ${servers[i]}\n\n`
            domains.push(servers[i])
        }
        if (showConfirmDialog) {
            UI.showDialog(
                title,
                message,
                [
                    {
                        text: "Cancel",
                        callback: () => {}
                    },
                    {
                        text: "Apply",
                        callback: () => {
                            this.overwriteApiDomains(domains)
                            this.refreshImgUrl(true)
                        }
                    }
                ]
            )
        } else {
            this.overwriteApiDomains(domains)
        }
    }

    /**
     *
     * @param showMessage {boolean}
     */
    async refreshImgUrl(showMessage) {
        let index = this.loadSetting('imageStream') || '1'
        let res = await this.get(
            `${this.baseUrl}/setting?app_img_shunt=${index}&express=`
        )
        let setting = JSON.parse(res)
        if (setting["img_host"]) {
            if (showMessage) {
                UI.showMessage(`Image Stream ${index}:\n${setting["img_host"]}`)
            }
            this.overwriteImgUrl(setting["img_host"])
        }
    }

    /**
     *
     * @param comic {object}
     * @returns {Comic}
     */
    parseComic(comic) {
        let id = String(comic.id ?? "")
        let author = String(comic.author ?? "")
        let title = String(comic.name ?? "")
        let description = String(comic.description ?? "")
        let cover = this.getCoverUrl(id)
        let tags = []
        if (comic?.category?.title) {
            tags.push(String(comic.category.title))
        }
        if (comic?.category_sub?.title && !tags.includes(String(comic.category_sub.title))) {
            tags.push(String(comic.category_sub.title))
        }
        return new Comic({
            id: id,
            title: title,
            subTitle: author,
            cover: cover,
            tags: tags,
            description: description
        })
    }

    /**
     *
     * @param input {string}
     * @param secret {string}
     * @returns {string}
     */
    convertData(input, secret) {  
        let key = Convert.encodeUtf8(Convert.hexEncode(Convert.md5(Convert.encodeUtf8(secret))))
        let data = Convert.decodeBase64(input)
        let decrypted = Convert.decryptAesEcb(data, key)
        let res = Convert.decodeUtf8(decrypted)
        let start = 0
        while (start < res.length && res[start] !== '{' && res[start] !== '[') {
            start++
        }
        let end = res.length - 1
        while(end > start && res[end] !== '}' && res[end] !== ']') {
            end--
        }
        return res.substring(start, end + 1)
    }

    _candidateUrls(url) {
        const m = /^https?:\/\/([^\/]+)(\/.*)$/.exec(url)
        if (!m) return [url]
        const primaryHost = m[1]
        const pathAndQuery = m[2]
        const domains = (Array.isArray(JM.apiDomains) && JM.apiDomains.length > 0)
            ? JM.apiDomains
            : JM.fallbackServers
        if (!domains.includes(primaryHost)) return [url]
        const list = [url]
        for (const d of domains) {
            if (d && d !== primaryHost) list.push(`https://${d}${pathAndQuery}`)
        }
        return list
    }

    async _tryReLogin() {
        const acc = this.loadData("account")
        if (!Array.isArray(acc) || !acc[0] || !acc[1]) return false
        try {
            await this.account.login(acc[0], acc[1])
            return true
        } catch (_) {
            return false
        }
    }

    /**
     *
     * @param url {string}
     * @returns {Promise<string>}
     */
    async get(url, _retried = false) {
        let kJmSecret = "185Hcomic3PAPP7R"
        const urls = this._candidateUrls(url)
        let lastErr = null
        for (const targetUrl of urls) {
            let time = Math.floor(Date.now() / 1000)
            let res = null
            try {
                res = await Network.get(targetUrl, this.getApiHeaders(time))
            } catch (e) {
                lastErr = e
                continue
            }
            if (res.status !== 200) {
                if (res.status === 401) {
                    let json = {}
                    try { json = JSON.parse(res.body) } catch (_) {}
                    let message = json.errorMsg
                    if (message === "請先登入會員") {
                        if (!_retried && await this._tryReLogin()) {
                            return await this.get(url, true)
                        }
                        if (this.isLogged) {
                            throw '登录状态已过期，请重新登录禁漫天堂账号'
                        }
                    }
                    throw message || __wbHttpErr(res)
                }
                lastErr = __wbHttpErr(res)
                continue
            }
            let json = JSON.parse(res.body)
            let data = json.data
            if (typeof data !== 'string') {
                throw json.errorMsg || '源站返回数据结构异常，请在源设置中切换禁漫分流后重试'
            }
            return this.convertData(data, `${time}${kJmSecret}`)
        }
        throw lastErr ?? '所有禁漫分流节点均连接失败，请检查网络代理或在源设置中切换分流'
    }

    async post(url, body, _retried = false) {
        let kJmSecret = "185Hcomic3PAPP7R"
        const urls = this._candidateUrls(url)
        let lastErr = null
        for (const targetUrl of urls) {
            let time = Math.floor(Date.now() / 1000)
            let res = null
            try {
                res = await Network.post(targetUrl, {
                    ...this.getApiHeaders(time),
                    "Content-Type": "application/x-www-form-urlencoded"
                }, body)
            } catch (e) {
                lastErr = e
                continue
            }
            if (res.status !== 200) {
                if (res.status === 401) {
                    let json = {}
                    try { json = JSON.parse(res.body) } catch (_) {}
                    let message = json.errorMsg
                    if (message === "請先登入會員") {
                        if (!_retried && url.indexOf('/login') === -1 && await this._tryReLogin()) {
                            return await this.post(url, body, true)
                        }
                        if (this.isLogged) {
                            throw '登录状态已过期，请重新登录禁漫天堂账号'
                        }
                    }
                    throw message || __wbHttpErr(res)
                }
                lastErr = __wbHttpErr(res)
                continue
            }
            let json = JSON.parse(res.body)
            let data = json.data
            if (typeof data !== 'string') {
                throw json.errorMsg || '源站返回数据结构异常，请在源设置中切换禁漫分流后重试'
            }
            return this.convertData(data, `${time}${kJmSecret}`)
        }
        throw lastErr ?? '所有禁漫分流节点均连接失败，请检查网络代理或在源设置中切换分流'
    }

    async dailyCheckIn(isTask = false) {
        if (this.dailyCheckInInProgress) return
        this.dailyCheckInInProgress = true
        const throwError = (msg) => {
            UI.showMessage(msg)
            throw msg
        }
        try {
            const lastCheckInDate = this.loadData("lastCheckInDate")
            const today = new Date().toLocaleDateString('zh-CN')
            if (lastCheckInDate && lastCheckInDate === today) {
                if (isTask) return
                throwError("Already checked in today")
            }
            if (!this.isLogged) {
                if (isTask) return
                throwError("Please login to check-in")
            }
            const uid = this.loadData("uid")
            if (!uid) {
                if (isTask) return
                throwError("Invalid uid, please login again")
            }
            const checkRecordRes = await this.get(`${this.baseUrl}/daily?user_id=${uid}`)
            const checkRecord = JSON.parse(checkRecordRes)
            if (!('daily_id' in checkRecord)) {
                if (isTask) return
                throwError("Invalid daily_id, check-in failed")
            }
            const daily_id = checkRecord.daily_id
            const checkResultRes = await this.post(`${this.baseUrl}/daily_chk`, `user_id=${uid}&daily_id=${daily_id}`)
            const checkResult = JSON.parse(checkResultRes)
            if (!checkResult.msg) {
                if (isTask) return
                throwError("Invalid check-in result, check-in failed")
            }
            UI.showMessage(checkResult.msg)
            this.saveData("lastCheckInDate", today)
        } finally {
            this.dailyCheckInInProgress = false
        }
    }

    // [Optional] account related
    account = {
        /**
         * [Optional] login with account and password, return any value to indicate success
         * @param account {string}
         * @param pwd {string}
         * @returns {Promise<any>}
         */
        login: async (account, pwd) => {
            let time = Math.floor(Date.now() / 1000)
            let res = await this.post(
                `${this.baseUrl}/login`,
                `username=${encodeURIComponent(account)}&password=${encodeURIComponent(pwd)}`
            )
            let json = JSON.parse(res)
            if (json.uid) {
                this.saveData("uid", json.uid)
            }
            return "ok"
        },

        /**
         * logout function, clear account related data
         */
        logout: () => {
            this.deleteData("uid")
            this.deleteData("lastCheckInDate")
            this.deleteData("_localStorage")
            this.deleteData("_cookies")
            for (let url of JM.apiDomains) {
                const fullUrl = /^https?:\/\//i.test(url) ? url : `https://${url}`
                Network.deleteCookies(fullUrl)
            }
        },

        // {string?} - register url
        registerWebsite: null
    }

    // explore page list
    explore = [
        {
            title: "最新A漫",
            type: "multiPageComicList",
            load: async (page) => this.categoryComics.load("最新A漫", "0", ["mr"], page),
        },
        {
            title: "热门排行",
            type: "multiPageComicList",
            load: async (page) => this.categoryComics.load("最新A漫", "0", ["mv"], page),
        },
        {
            title: "韩漫",
            type: "multiPageComicList",
            load: async (page) => this.categoryComics.load("韓漫", "hanman", ["mr"], page),
        },
        {
            title: "3D漫画",
            type: "multiPageComicList",
            load: async (page) => this.categoryComics.load("3D", "3D", ["mr"], page),
        },
        {
            // title of the page.
            // title is used to identify the page, it should be unique
            title: "精选推荐",

            /// multiPartPage or multiPageComicList or mixed
            type: "multiPartPage",

            /**
             * load function
             * @param page {number | null} - page number, null for `singlePageWithMultiPart` type
             * @returns {{}}
             * - for `multiPartPage` type, return [{title: string, comics: Comic[], viewMore: string?}]
             * - for `multiPageComicList` type, for each page(1-based), return {comics: Comic[], maxPage: number}
             * - for `mixed` type, use param `page` as index. for each index(0-based), return {data: [], maxPage: number?}, data is an array contains Comic[] or {title: string, comics: Comic[], viewMore: string?}
             */
            load: async (page) => {
                let res = await this.get(`${this.baseUrl}/promote?page=0`)
                let result = []

                for(let e of JSON.parse(res)) {
                    let title = e["title"]
                    let type = e.type
                    let id = e.id.toString()
                    let viewParam = `promote_${id}`
                    if (type === 'category_id') {
                        viewParam = e.slug
                    }
                    if (['library', 'novels'].includes(type)) {
                        continue
                    }
                    let comics = (e.content || []).map((e) => this.parseComic(e))
                    result.push({
                        title: e.title,
                        comics: comics,
                        viewMore: `category:${title}@${viewParam}`
                    })
                }

                return result
            },
        }
    ]

    // categories
    category = {
        /// title of the category page, used to identify the page, it should be unique
        title: "禁漫天堂",
        parts: [
            {
                name: "每週必看",
                type: "fixed",
                categories: ["每週必看"],
                itemType: "category",
            },
            {
                name: "成人A漫",
                type: "fixed",
                categories: ["最新A漫", "同人", "單本", "短篇", "其他類", "韓漫", "美漫", "Cosplay", "3D", "禁漫漢化組"],
                itemType: "category",
                categoryParams: [
                    "0",
                    "doujin",
                    "single",
                    "short",
                    "another",
                    "hanman",
                    "meiman",
                    "another_cosplay",
                    "3D",
                    "禁漫漢化組"
                ],
            },
            {
                name: "主題A漫",
                type: "fixed",
                categories: [
                    '無修正',
                    '劇情向',
                    '青年漫',
                    '校服',
                    '純愛',
                    '人妻',
                    '教師',
                    '百合',
                    'Yaoi',
                    '性轉',
                    'NTR',
                    '女裝',
                    '癡女',
                    '全彩',
                    '女性向',
                    '完結',
                    '純愛',
                    '禁漫漢化組'
                ],
                itemType: "search",
            },
            {
                name: "角色扮演",
                type: "fixed",
                categories: [
                    '御姐',
                    '熟女',
                    '巨乳',
                    '貧乳',
                    '女性支配',
                    '教師',
                    '女僕',
                    '護士',
                    '泳裝',
                    '眼鏡',
                    '連褲襪',
                    '其他制服',
                    '兔女郎'
                ],
                itemType: "search",
            },
            {
                name: "特殊PLAY",
                type: "fixed",
                categories: [
                    '群交',
                    '足交',
                    '束縛',
                    '肛交',
                    '阿黑顏',
                    '藥物',
                    '扶他',
                    '調教',
                    '野外露出',
                    '催眠',
                    '自慰',
                    '觸手',
                    '獸交',
                    '亞人',
                    '怪物女孩',
                    '皮物',
                    'ryona',
                    '騎大車'
                ],
                itemType: "search",
            },
            {
                name: "其他標籤",
                type: "fixed",
                categories: ['CG', '重口', '獵奇', '非H', '血腥暴力', '站長推薦'],
                itemType: "search",
            },
        ],
        // enable ranking page
        enableRankingPage: true,
    }

    /// category comic loading related
    categoryComics = {
        /**
         * load comics of a category
         * @param category {string} - category name
         * @param param {string?} - category param
         * @param options {string[]} - options from optionList
         * @param page {number} - page number
         * @returns {Promise<{comics: Comic[], maxPage: number}>}
         */
        load: async (category, param, options, page) => {
            if (!page) page = 1
            if (param && String(param).startsWith("promote_")) {
                const promoteId = encodeURIComponent(String(param).substring(8))
                let res = await this.get(`${this.baseUrl}/promote_list?id=${promoteId}&page=${page}`)
                let data = JSON.parse(res)
                let list = data.list || data.content || []
                let total = Number(data.total) || list.length
                let maxPage = Math.max(1, Math.ceil(total / 30))
                let comics = list.map((e) => this.parseComic(e))
                return {
                    comics: comics,
                    maxPage: maxPage
                }
            }
            if (category !== "每週必看") {
                param ??= category
                param = encodeURIComponent(param)
                const order = (options && options[0]) ? options[0] : "mr"
                let res = await this.get(`${this.baseUrl}/categories/filter?o=${order}&c=${param}&page=${page}`)
                let data = JSON.parse(res)
                let total = Number(data.total) || 0
                let maxPage = Math.max(1, Math.ceil(total / 80))
                let comics = (data.content || []).map((e) => this.parseComic(e))
                return {
                    comics: comics,
                    maxPage: maxPage
                }
            } else {
                let weekId = options && options[0]
                let weekType = (options && options[1]) || "manga"
                if (!weekId) {
                    let wRes = await this.get(`${this.baseUrl}/week`)
                    let wData = JSON.parse(wRes)
                    weekId = wData?.categories?.[0]?.id
                }
                let res = await this.get(`${this.baseUrl}/week/filter?id=${weekId}&type=${weekType}&page=${Math.max(0, page - 1)}`)
                let data = JSON.parse(res)
                let comics = (data.list || []).map((e) => this.parseComic(e))
                return {
                    comics: comics,
                    maxPage: 1
                }
            }
        },
        /**
         * [Optional] load options dynamically. If `optionList` is provided, this will be ignored.
         * @param category {string}
         * @param param {string?}
         * @return {Promise<{options: string[], label?: string}[]>} - return a list of option group, each group contains a list of options
         */
        optionLoader: async (category, param) => {
            if (param && String(param).startsWith("promote_")) {
                return []
            }
            if (category !== "每週必看") {
                return [
                    {
                        label: "排序",
                        // For a single option, use `-` to separate the value and text, left for value, right for text
                        options: [
                            "mr-最新",
                            "mv-總排行",
                            "mv_m-月排行",
                            "mv_w-周排行",
                            "mv_t-日排行",
                            "mp-最多圖片",
                            "tf-最多喜歡",
                        ],
                    }
                ]
            } else {
                let res = await this.get(`${this.baseUrl}/week`)
                let data = JSON.parse(res)
                let options = []
                for (let e of data["categories"]) {
                    options.push(`${e["id"]}-${e["time"]}`)
                }
                return [
                    {
                        label: "時間",
                        options: options,
                    },
                    {
                        label: "類型",
                        options: [
                          "manga-日漫",
                          "hanman-韓漫",
                          "another-其他",
                        ]
                    }
                ]
            }
        },
        ranking: {
            // For a single option, use `-` to separate the value and text, left for value, right for text
            options: [
                "mv-總排行",
                "mv_m-月排行",
                "mv_w-周排行",
                "mv_t-日排行",
            ],
            /**
             * load ranking comics
             * @param option {string} - option from optionList
             * @param page {number} - page number
             * @returns {Promise<{comics: Comic[], maxPage: number}>}
             */
            load: async (option, page) => {
                return this.categoryComics.load("總排行", "0", [option], page)
            }
        }
    }

    /// search related
    search = {
        /**
         * load search result
         * @param keyword {string}
         * @param options {(string | null)[]} - options from optionList
         * @param page {number}
         * @returns {Promise<{comics: Comic[], maxPage: number}>}
         */
        load: async (keyword, options, page) => {
            keyword = keyword.trim()
            keyword = encodeURIComponent(keyword)
            keyword = keyword.replace(/%20/g, '+')
            const order = (options && options[0]) ? String(options[0]).split('-')[0] : 'mr'
            let url = `${this.baseUrl}/search?search_query=${keyword}&o=${order}`
            if(page > 1) {
                url += `&page=${page}`
            }
            let res = await this.get(url)
            let data = JSON.parse(res)
            let total = data.total
            let maxPage = Math.ceil(total / 80)
            let comics = data.content.map((e) => this.parseComic(e))
            return {
                comics: comics,
                maxPage: maxPage
            }
        },

        // provide options for search
        optionList: [
            {
                type: "select",
                // For a single option, use `-` to separate the value and text, left for value, right for text
                options: [
                    "mr-最新",
                    "mv-總排行",
                    "mv_m-月排行",
                    "mv_w-周排行",
                    "mv_t-日排行",
                    "mp-最多圖片",
                    "tf-最多喜歡",
                ],
                // option label
                label: "排序",
            }
        ],
    }

    // favorite related
    favorites = {
        multiFolder: true,
        /**
         * add or delete favorite.
         * throw `Login expired` to indicate login expired, App will automatically re-login and re-add/delete favorite
         * @param comicId {string}
         * @param folderId {string}
         * @param isAdding {boolean} - true for add, false for delete
         * @param favoriteId {string?} - [Comic.favoriteId]
         * @returns {Promise<any>} - return any value to indicate success
         */
        addOrDelFavorite: async (comicId, folderId, isAdding, favoriteId) => {
            if (isAdding) {
                await this.post(`${this.baseUrl}/favorite`, `aid=${comicId}`)
                await this.post(`${this.baseUrl}/favorite_folder`, `type=move&folder_id=${folderId}&aid=${comicId}`)
            } else {
                await this.post(`${this.baseUrl}/favorite`, `aid=${comicId}`)
            }
        },
        /**
         * load favorite folders.
         * throw `Login expired` to indicate login expired, App will automatically re-login retry.
         * if comicId is not null, return favorite folders which contains the comic.
         * @param comicId {string?}
         * @returns {Promise<{folders: {[p: string]: string}, favorited: string[]}>} - `folders` is a map of folder id to folder name, `favorited` is a list of folder id which contains the comic
         */
        loadFolders: async (comicId) => {
            let res = await this.get(`${this.baseUrl}/favorite`)
            let folders = {
                "0": this.translate("All")
            }
            let json = JSON.parse(res)
            for (let e of json.folder_list) {
                folders[e.FID.toString()] = e.name
            }
            return {
                folders: folders,
                favorited: []
            }
        },
        /**
         * add a folder
         * @param name {string}
         * @returns {Promise<any>} - return any value to indicate success
         */
        addFolder: async (name) => {
            await this.post(`${this.baseUrl}/favorite_folder`, `type=add&folder_name=${name}`)
        },
        /**
         * delete a folder
         * @param folderId {string}
         * @returns {Promise<void>} - return any value to indicate success
         */
        deleteFolder: async (folderId) => {
            await this.post(`${this.baseUrl}/favorite_folder`, `type=del&folder_id=${folderId}`)
        },
        /**
         * load comics in a folder
         * throw `Login expired` to indicate login expired, App will automatically re-login retry.
         * @param page {number}
         * @param folder {string?} - folder id, null for non-multi-folder
         * @returns {Promise<{comics: Comic[], maxPage: number}>}
         */
        loadComics: async (page, folder) => {
            let order = this.loadSetting('favoriteOrder')
            let res = await this.get(`${this.baseUrl}/favorite?folder_id=${folder}&page=${page}&o=${order}`)
            let json = JSON.parse(res)
            let total = json.total
            let maxPage = Math.ceil(total / 20)
            let comics = json.list.map((e) => this.parseComic(e))
            return {
                comics: comics,
                maxPage: maxPage
            }
        },
        singleFolderForSingleComic: true,
    }

    /// single comic related
    comic = {
        /**
         * load comic info
         * @param id {string}
         * @returns {Promise<ComicDetails>}
         */
        loadInfo: async (id) => {
            if (id.startsWith('jm')) {
                id = id.substring(2)
            }
            let res = await this.get(`${this.baseUrl}/album?id=${id}`);
            let data = JSON.parse(res)
            let author = data.author ?? []
            let works = data.works ?? []
            let actors = data.actors ?? []
            let chapters = new Map()
            let series = (data.series ?? []).sort((a, b) => a.sort - b.sort)
            for(let e of series) {
                let title = e.name ?? ''
                title = title.trim()
                if(title.length === 0) {
                    title = `第${e["sort"]}話`
                }
                let id = e.id.toString()
                chapters.set(id, title)
            }
            if(chapters.size === 0) {
                chapters.set(id, '第1話')
            }
            let tags = data.tags ?? []
            let related = data["related_list"].map((e) => new Comic({
                id: e.id.toString(),
                title: e.name,
                subtitle: e.author ?? "",
                cover: this.getCoverUrl(e.id),
                description: e.description ?? ""
            }))
            let updateTimeStamp = data["addtime"];
            let date = new Date(updateTimeStamp * 1000)
            let updateDate = `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;

            return new ComicDetails({
                title: data.name,
                cover: this.getCoverUrl(id),
                description: data.description,
                likesCount: parseInt(data.likes, 10) || 0,
                chapters: chapters,
                tags: {
                    "Author": author,
                    "Tag": tags,
                    "Work": works,
                    "Actor": actors,
                    "View": data.total_views ? [data.total_views] : [],
                },
                recommend: related,
                isFavorite: data.is_favorite ?? false,
                isLiked: data.liked ?? false,
                updateTime: updateDate,
            })
        },
        /**
         * load images of a chapter
         * @param comicId {string}
         * @param epId {string?}
         * @returns {Promise<{images: string[]}>}
         */
        loadEp: async (comicId, epId) => {
            let res = await this.get(`${this.baseUrl}/chapter?id=${epId}`);
            let data = JSON.parse(res)
            let images = data.images.map((e) => this.getImageUrl(epId, e))
            return {
                images: images
            }
        },
        /**
         * [Optional] provide configs for an image loading
         * @param url
         * @param comicId
         * @param epId
         * @returns {{} | Promise<{}>}
         */
        onImageLoad: (url, comicId, epId) => {
            const scrambleId = 220980
            const cleanPath = String(url).split('?')[0]
            const slashIdx = cleanPath.lastIndexOf('/')
            const fileName = slashIdx >= 0 ? cleanPath.substring(slashIdx + 1) : cleanPath
            const dotIdx = fileName.lastIndexOf('.')
            const pictureName = dotIdx > 0 ? fileName.substring(0, dotIdx) : fileName
            epId = Number(epId);
            let num = 0
            if(epId < scrambleId) {
                num = 0
            } else if (epId < 268850) {
                num = 10
            } else if (epId > 421926) {
                let str = epId.toString() + pictureName
                let bytes = Convert.encodeUtf8(str)
                let hash = Convert.md5(bytes)
                let hashStr = Convert.hexEncode(hash)
                let charCode = hashStr.charCodeAt(hashStr.length-1)
                let remainder = charCode % 8
                num = remainder * 2 + 2
            } else {
                let str = epId.toString() + pictureName
                let bytes = Convert.encodeUtf8(str)
                let hash = Convert.md5(bytes)
                let hashStr = Convert.hexEncode(hash)
                let charCode = hashStr.charCodeAt(hashStr.length-1)
                let remainder = charCode % 10
                num = remainder * 2 + 2
            }
            if (num <= 1) {
                return {
                    headers: this.getImgHeaders()
                }
            }
            return {
                headers: this.getImgHeaders(),
                // gif 图片不需要修改
                modifyImage: url.endsWith(".gif") ? null : `
                    let modifyImage = (image) => {
                        const num = ${num}
                        let blockSize = Math.floor(image.height / num)
                        let remainder = image.height % num
                        let blocks = []
                        for(let i = 0; i < num; i++) {
                            let start = i * blockSize
                            let end = start + blockSize + (i !== num - 1 ? 0 : remainder)
                            blocks.push({
                                start: start,
                                end: end
                            })
                        }
                        let res = Image.empty(image.width, image.height)
                        let y = 0
                        for(let i = blocks.length - 1; i >= 0; i--) {
                            let block = blocks[i]
                            let currentHeight = block.end - block.start
                            res.fillImageRangeAt(0, y, image, 0, block.start, image.width, currentHeight)
                            y += currentHeight
                        }
                        return res
                    }
                `,
            }
        },
        /**
         * [Optional] provide configs for a thumbnail loading
         * @param url {string}
         * @returns {{}}
         */
        onThumbnailLoad: (url) => {
            return {
                headers: this.getImgHeaders()
            }
        },
        /**
         * [Optional] like or unlike a comic
         * @param id {string}
         * @param isLike {boolean} - true for like, false for unlike
         * @returns {Promise<void>}
         */
        likeComic: async (id, isLike) => {
            let res = await this.post(`${this.baseUrl}/like`, `id=${id}`)
            let json = JSON.parse(res)
            if (json.code !== 200 || json.status === 'error') {
                throw json.msg ?? '点赞操作失败，请检查登录状态或稍后重试'
            }
            return "ok"
        },
        /**
         * [Optional] load comments
         * @param comicId {string}
         * @param subId {string?} - ComicDetails.subId
         * @param page {number}
         * @param replyTo {string?} - commentId to reply, not null when reply to a comment
         * @returns {Promise<{comments: Comment[], maxPage: number?}>}
         */
        loadComments: async (comicId, subId, page, replyTo) => {
            let res = await this.get(`${this.baseUrl}/forum?mode=manhua&aid=${comicId}&page=${page}`)
            let json = JSON.parse(res)
            const pageSize = 6
            return {
                comments: json.list.map((e) => new Comment({
                    avatar: this.getAvatarUrl(e.photo),
                    userName: e.username,
                    time: e.addtime,
                    content: e.content.substring(e.content.indexOf('>') + 1, e.content.lastIndexOf('<')),
                })),
                maxPage: Math.floor(json.total / pageSize) + 1
            }
        },
        /**
         * [Optional] send a comment, return any value to indicate success
         * @param comicId {string}
         * @param subId {string?} - ComicDetails.subId
         * @param content {string}
         * @param replyTo {string?} - commentId to reply, not null when reply to a comment
         * @returns {Promise<any>}
         */
        sendComment: async (comicId, subId, content, replyTo) => {
            let res = await this.post(`${this.baseUrl}/comment`, `aid=${comicId}&comment=${encodeURIComponent(content)}&status=undefined`)
            let json = JSON.parse(res)
            if (json.status === "fail") {
                throw json.msg ?? '发送评论失败，请检查登录状态或稍后重试'
            }
            return "ok"
        },
        // {string?} - regex string, used to identify comic id from user input
        idMatch: "^(\\d+|jm\\d+)$",
        /**
         * [Optional] Handle tag click event
         * @param namespace {string}
         * @param tag {string}
         * @returns {{action: string, keyword: string, param: string?}}
         */
        onClickTag: (namespace, tag) => {
            return {
                action: 'search',
                keyword: tag,
            }
        },
    }


    /*
    [Optional] settings related
    Use this.loadSetting to load setting
    ```
    let setting1Value = this.loadSetting('setting1')
    console.log(setting1Value)
    ```
     */
    settings = {
        refreshDomains: {
            title: "Refresh Domain List",
            type: "callback",
            buttonText: "Refresh",
            callback: () => this.refreshApiDomains(true)
        },
        refreshDomainsOnStart: {
            title: "Refresh Domain List on Startup",
            type: "switch",
            default: true,
        },
        apiDomain: {
            title: "Api Domain",
            type: "select",
            options: [
                {
                    value: '1',
                },
                {
                    value: '2',
                },
                {
                    value: '3',
                },
                {
                    value: '4',
                },
            ],
            default: "1",
        },
        imageStream: {
            title: "Image Stream",
            type: "select",
            options: [
                {
                    value: '1',
                },
                {
                    value: '2',
                },
                {
                    value: '3',
                },
                {
                    value: '4',
                },
            ],
            default: "1",
        },
        favoriteOrder: {
            title: "Favorite Order",
            type: "select",
            options: [
                {
                    value: 'mr',
                    text: 'Add Time',
                },
                {
                    value: 'mp',
                    text: 'Update Time',
                }
            ],
            default: 'mr'
        },
        dailyCheckInTask: {
            title: "Daily Check-in Task",
            type: "switch",
            default: false
        },
        dailyCheckIn: {
            title: "Manual Check-In",
            type: "callback",
            buttonText: "Check-In",
            callback: () => this.dailyCheckIn()
        },
    }

    // [Optional] translations for the strings in this config
    translation = {
        'zh_CN': {
            'Refresh Domain List': '刷新域名列表',
            'Refresh': '刷新',
            'Refresh Domain List on Startup': '启动时刷新域名列表',
            'Api Domain': 'Api域名',
            'Image Stream': '图片分流',
            'Favorite Order': '收藏夹排序',
            'Daily Check-in Task': '每日自动签到',
            'Manual Check-In': '手动签到',
            'Check-In': '签到',
            'Add Time': '添加时间',
            'Update Time': '更新时间',
            'All': '全部',
            'Author': '作者',
            'Tag': '标签',
            'Work': '作品',
            'Actor': '角色',
            'View': '浏览量',
        },
        'zh_TW': {
            'Refresh Domain List': '刷新域名列表',
            'Refresh': '刷新',
            'Refresh Domain List on Startup': '啟動時刷新域名列表',
            'Api Domain': 'Api域名',
            'Image Stream': '圖片分流',
            'Favorite Order': '收藏夾排序',
            'Daily Check-in Task': '每日自動簽到',
            'Manual Check-In': '手動簽到',
            'Check-In': '簽到',
            'Add Time': '添加時間',
            'Update Time': '更新時間',
            'All': '全部',
            'Author': '作者',
            'Tag': '標籤',
            'Work': '作品',
            'Actor': '角色',
            'View': '瀏覽量',
        },
    }
}
