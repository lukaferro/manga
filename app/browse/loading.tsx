import LoadingGrid from "@/components/browse/LoadingGrid";
import styles from "./browse.module.css";

export default function Loading() {
  return (
    <main className={styles.page}>
      <h1 className={styles.title}>Browse</h1>
      <div className={styles.skeletonFilterBar} />
      <LoadingGrid />
    </main>
  );
}
