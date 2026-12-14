import { mediaUrl } from '../../api.js';
import { useSettings } from '../../components/useSettings.js';

/** Page title band. `art` is the built-in drawing; staff can replace it per page (`pageKey`) under Settings, Images. */
export const PageHead = ({ title, children, art, pageKey }) => {
  const photo = useSettings()?.images?.pages?.[pageKey];
  const show = photo || art;
  return (
    <section className={`page-head${show ? ' has-art' : ''}`}>
      <div className="wrap page-head-in">
        <div><h1>{title}</h1>{children && <p>{children}</p>}</div>
        {show && <div className={`page-head-art${photo ? ' has-photo' : ''}`}>{photo ? <img src={mediaUrl(photo)} alt="" /> : art}</div>}
      </div>
    </section>
  );
};
