import http from 'node:http'
import https from 'node:https'
import { UpstreamError } from './http.js'

export interface PatientOptions {
  method?: 'GET' | 'POST'
  headers?: Record<string, string>
  body?: string
  connectMs: number
  totalMs: number
}

export interface PatientResponse {
  status: number
  text: string
  cookie: string
}

const agents = { 'http:': new http.Agent({ keepAlive: true }), 'https:': new https.Agent({ keepAlive: true }) }

export function patientRequest(source: string, url: string, options: PatientOptions): Promise<PatientResponse> {
  const target = new URL(url)
  const secure = target.protocol === 'https:'
  const { request } = secure ? https : http
  return new Promise((resolve, reject) => {
    const fail = () => {
      clearTimeout(connecting)
      reject(new UpstreamError(source, 504))
    }
    const req = request(
      target,
      {
        method: options.method ?? 'GET',
        headers: options.body === undefined ? options.headers : { ...options.headers, 'content-length': Buffer.byteLength(options.body) },
        agent: agents[secure ? 'https:' : 'http:'],
        signal: AbortSignal.timeout(options.totalMs),
      },
      (res) => {
        const chunks: Buffer[] = []
        res.on('data', (chunk: Buffer) => chunks.push(chunk))
        res.on('error', fail)
        res.on('end', () =>
          resolve({
            status: res.statusCode ?? 0,
            text: Buffer.concat(chunks).toString('utf8'),
            cookie: (res.headers['set-cookie'] ?? []).map((c) => c.split(';')[0]).join('; '),
          }),
        )
      },
    )
    const connecting = setTimeout(() => req.destroy(new Error('connect timeout')), options.connectMs)
    req.on('socket', (socket) => {
      if (socket.connecting) socket.once('connect', () => clearTimeout(connecting))
      else clearTimeout(connecting)
    })
    req.on('error', fail)
    req.end(options.body)
  })
}
