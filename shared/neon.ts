export function parseNeonUrl(value:string, pooled=true) {
  if (!URL.canParse(value)) throw new Error("Invalid Neon URL")
  const url = new URL(value)
  const host = url.hostname.toLowerCase()
  const user = decodeURIComponent(url.username)
  const database = decodeURIComponent(url.pathname.slice(1))
  const password = decodeURIComponent(url.password)
  if (!['postgres:','postgresql:'].includes(url.protocol) || !/^ep-[a-z0-9-]+(?:\.[a-z0-9-]+)+\.neon\.tech$/.test(host)
    || host.split('.')[0]!.endsWith('-pooler')!==pooled || (url.port && url.port!=='5432')
    || (pooled && password.length<24) || !user || (user==='rail_runtime')!==pooled || !password || !/^[A-Za-z0-9_-]{1,63}$/.test(database)
    || url.hash || ![null,'require','verify-full'].includes(url.searchParams.get('sslmode'))) {
    throw new Error('Invalid Neon URL')
  }
  // pg can replace ssl options if passed a connectionString. Use discrete fields.
  return {host,user,database,password,port:5432,ssl:{rejectUnauthorized:true,servername:host},
    enableChannelBinding:true,connectionTimeoutMillis:20000}
}
