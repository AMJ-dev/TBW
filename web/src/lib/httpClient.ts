import axios, { AxiosInstance, AxiosRequestConfig, AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { api_url } from '@/lib/constants'
import { toast } from 'sonner'

declare module 'axios' {
    interface AxiosRequestConfig {
        showLoading?: boolean
    }
    interface InternalAxiosRequestConfig {
        showLoading?: boolean
    }
}

type LoadingListener = (loading: boolean) => void

export interface Resp {
    status: number
    error: boolean
    success: boolean
    message: string
    data: any
    meta?: any
    code: any
}

let listeners = new Set<LoadingListener>()
let active = 0
const notify = () => listeners.forEach(fn => fn(active > 0))

const showReadRetry = (message: string) => {
    toast.error(message, {
        action: {
            label: 'Retry',
            onClick: () => window.location.reload(),
        },
    })
}

export const onLoadingChange = (fn: (isLoading: boolean) => void): (() => void) => {
    listeners.add(fn)
    return () => listeners.delete(fn)
}

export const http: AxiosInstance = axios.create({
    baseURL: api_url,
    withCredentials: true,
    headers: {    
        "Content-Type": "multipart/form-data",
        "Accept": "application/json"
    }
})

// React StrictMode replays mount effects in development. Coalesce identical in-flight reads.
const originalGet = http.get.bind(http)
const inFlightGets = new Map<string, Promise<AxiosResponse>>()
http.get = ((url: string, config?: AxiosRequestConfig) => {
    if (config?.signal || config?.cancelToken) return originalGet(url, config)

    const requestConfig = { ...config, url, method: 'get' }
    const key = `${http.getUri(requestConfig)}|${config?.responseType ?? ''}|${config?.showLoading ?? true}`
    const existing = inFlightGets.get(key)
    if (existing) return existing

    const request = originalGet(url, config)
    inFlightGets.set(key, request)
    const release = () => {
        if (inFlightGets.get(key) === request) inFlightGets.delete(key)
    }
    void request.then(release, release)
    return request
}) as AxiosInstance['get']

http.interceptors.request.use((cfg: InternalAxiosRequestConfig) => {
    if (cfg.showLoading !== false) {
        active += 1
        notify()
    }
    return cfg
}, e => Promise.reject(e))

http.interceptors.response.use(
    (res: AxiosResponse) => {
        if ((res.config as AxiosRequestConfig).showLoading !== false) {
            active = Math.max(0, active - 1)
            notify()
        }
        const method = res.config.method?.toUpperCase()
        const responseData = res.data
        if (method === 'GET' && responseData?.error === true) {
            const message = responseData?.message || responseData?.data
            showReadRetry(typeof message === 'string' ? message : 'Could not load this page data.')
        }
        return res
    },
    err => {
        const cfg = err.config as AxiosRequestConfig | undefined
        if (cfg?.showLoading !== false) {
            active = Math.max(0, active - 1)
            notify()
        }

        if (err.response) {
            const status = err.response.status
            const responseData = err.response.data
            console.log({status})
            if (cfg?.method?.toUpperCase() === 'GET' && status !== 401 && status !== 403 && status !== 405) {
                const message = responseData?.message || responseData?.data
                showReadRetry(typeof message === 'string' ? message : 'Could not load this page data.')
            }
            if (status === 401 || status === 403 || status === 405) {
                if (status === 403 && responseData?.code === 'ACCOUNT_SUSPENDED') {
                    console.log('Account is suspended:', responseData.data)
                    window.location.href = '/account-suspended'
                } else if (status === 405) {
                    console.log('Invalid token / Method Not Allowed:', responseData?.data)
                    window.location.href = '/unauthorized'
                }
            }
        } else if (cfg?.method?.toUpperCase() === 'GET') {
            showReadRetry('Could not reach the server to load this page data.')
        }
        return Promise.reject(err)
    }
)

export const withNoLoading: AxiosRequestConfig = {
    showLoading: false
}
