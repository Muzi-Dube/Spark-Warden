import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createApp } from './app.js'

const port = process.env.PORT || 8080

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  createApp().listen(port, '0.0.0.0', () => {
    console.log(`SparkCheck on ${port}`)
  })
}
