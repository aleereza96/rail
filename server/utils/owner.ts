export function isOwner(profile:unknown) {
  if (!profile || typeof profile!=='object') return false
  const {id,login} = profile as Record<string,unknown>
  return id===68989326 && login==='aleereza96'
}
