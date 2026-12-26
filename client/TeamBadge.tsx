import india from 'flag-icons/flags/1x1/in.svg'
import australia from 'flag-icons/flags/1x1/au.svg'
import england from 'flag-icons/flags/1x1/gb-eng.svg'
import southAfrica from 'flag-icons/flags/1x1/za.svg'
import newZealand from 'flag-icons/flags/1x1/nz.svg'
import pakistan from 'flag-icons/flags/1x1/pk.svg'
import sriLanka from 'flag-icons/flags/1x1/lk.svg'
import bangladesh from 'flag-icons/flags/1x1/bd.svg'
import afghanistan from 'flag-icons/flags/1x1/af.svg'
import ireland from 'flag-icons/flags/1x1/ie.svg'

const flags: Record<string, string> = {
  India: india,
  Australia: australia,
  England: england,
  'New Zealand': newZealand,
  'South Africa': southAfrica,
  Pakistan: pakistan,
  'Sri Lanka': sriLanka,
  Bangladesh: bangladesh,
  Afghanistan: afghanistan,
  Ireland: ireland,
}
export function TeamBadge({ name }: { name: string }) {
  const flag = flags[name.replace(/ (Women|Under-19s)$/, '')]
  const words = name.split(' ')
  const initials =
    words.length === 1
      ? name.slice(0, 2)
      : words
          .slice(0, 3)
          .map((w) => w[0])
          .join('')
  return flag ? (
    <img src={flag} alt="" width="76" height="76" />
  ) : (
    <span className="club" aria-hidden="true">
      {initials.toUpperCase()}
    </span>
  )
}
