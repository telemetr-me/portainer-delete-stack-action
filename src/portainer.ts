import axios from 'axios'
import type {AxiosInstance, InternalAxiosRequestConfig} from 'axios'
import {CustomError} from 'ts-custom-error'

interface LoginResponse {
  jwt: string
}

interface Swarm {
  id: string
}

interface ResourceControl {
  id: number
}

export interface Stack {
  id: number
  name: string
  resourceControl: ResourceControl
}

export interface InputStack {
  endpointId: number
  name: string
  stack: string
  vars: {[key: string]: string}
}

export interface PatchStack {
  id: number
  endpointId: number
  stack: string
  vars: {[key: string]: string}
  prune: boolean
}

export interface InputResourceControl {
  id: number
  administratorsOnly?: boolean
  public?: boolean
  teams?: number[]
  users?: number[]
}

export interface Team {
  id: number
  name: string
}

export class PortainerError extends CustomError {
  constructor(
    public status: number,
    public message: string,
    public details: string
  ) {
    super(message)
  }
}

export class PortainerClient {
  private readonly client: AxiosInstance
  private token?: string

  constructor(url: URL) {
    if (url.pathname !== '/api/') {
      url.pathname = '/api/'
    }

    this.client = axios.create({
      baseURL: url.toString(),
      // Адрес Portainer могут задать через http://, а сервер переведёт на https.
      // axios с 1.22 при смене протокола снимает токен, и выкат получал бы 401.
      // Возвращаем его, только когда имя сервера то же и новый адрес — https.
      beforeRedirect: (options, _response, request) => {
        const from = new URL(request.url)
        if (
          this.token &&
          from.protocol === 'http:' &&
          options.protocol === 'https:' &&
          options.hostname === from.hostname
        ) {
          options.headers['Authorization'] = `Bearer ${this.token}`
        }
      }
    })

    this.client.interceptors.request.use(
      (config: InternalAxiosRequestConfig): InternalAxiosRequestConfig => {
        if (this.token) {
          config.headers['Authorization'] = `Bearer ${this.token}`
        }

        return config
      }
    )

    this.client.interceptors.response.use(
      response => response,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      async (error: any) => {
        // Ответа нет вовсе (обрыв, таймаут, закрытый порт): статус 0.
        if (!error.response) {
          return Promise.reject(
            new PortainerError(
              0,
              `нет ответа от Portainer: ${error.message}`,
              ''
            )
          )
        }

        // Тело ответа не всегда JSON с полем message (например, страница
        // ошибки прокси), поэтому читаем его осторожно.
        const data = error.response.data
        const message =
          data && typeof data === 'object' && data.message
            ? String(data.message)
            : `HTTP ${error.response.status}`
        const details =
          data && typeof data === 'object' && data.details
            ? String(data.details)
            : ''

        return Promise.reject(
          new PortainerError(error.response.status, message, details)
        )
      }
    )
  }

  get isAuthorized(): boolean {
    return Boolean(this.token)
  }

  async getSwarm(endpointId: number): Promise<Swarm> {
    const {data} = await this.client.get(
      `/endpoints/${endpointId}/docker/swarm`
    )

    return {
      id: data.ID
    }
  }

  async login(user: string, pass: string): Promise<void> {
    const response = await this.client.post<LoginResponse>('/auth', {
      username: user,
      password: pass
    })

    this.token = response.data.jwt
  }

  async getStacks(swarmId: string): Promise<Stack[]> {
    const response = await this.client.get('/stacks', {
      params: {
        filters: JSON.stringify({
          SwarmId: swarmId
        })
      }
    })

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return response.data.map((item: any) => ({
      id: item.Id,
      name: item.Name,
      resourceControl: {
        id: item.ResourceControl.Id
      }
    }))
  }

  async deleteStack(endpointId: Number, stackId: Number): Promise<void> {
    await this.client.delete(`/stacks/${stackId}`, {
      params: {
        endpointId,
        external: 'false'
      }
    })
  }
}
