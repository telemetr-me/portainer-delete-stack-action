import * as core from '@actions/core'
import * as config from './config'
import {PortainerClient} from './portainer'

// Запрос, который так и не завершился (например, прокси молча закрыл соединение),
// не держит процесс: Node вышел бы с кодом 0, и шаг выглядел бы успешным.
let finished = false
process.on('exit', () => {
  if (!finished) {
    core.setFailed('действие оборвалось: Portainer так и не ответил')
  }
})

async function run(): Promise<void> {
  try {
    const cfg = config.parse()
    core.debug(`parsed config: ${cfg}`)

    core.startGroup('Auth')
    const portainer = new PortainerClient(cfg.portainer.url)
    await portainer.login(cfg.portainer.username, cfg.portainer.password)
    core.endGroup()

    core.startGroup('Get State')
    core.info(`get current swarm id of endpoint #${cfg.portainer.endpoint}`)
    const swarm = await portainer.getSwarm(cfg.portainer.endpoint)

    core.info(`get stacks of swarm cluster ${swarm.id}`)
    const stacks = await portainer.getStacks(swarm.id)

    const stack = stacks.find(item => item.name === cfg.stack.name)

    if (!stack) {
      throw Error(`stack "${cfg.stack.name}" is not found`)
    }
    core.endGroup()

    core.startGroup('Delete Stack')
    await portainer.deleteStack(cfg.portainer.endpoint, stack.id)
    core.endGroup()
  } catch (error) {
    core.setFailed(error.message)
  }
  finished = true
}

run()
