/* ============================================================
   仓库 —— 库存算术（纯函数，可单测）

   整个仓库模块的正确性都压在这几个公式上，所以它们单独放一个
   不碰数据库的文件里，能被单元测试直接调用。

       在库量 = 入库量 − 已出库量
       可用量 = 在库量 − 已被出库单预留量

   为什么要区分这两个数：
     · 仓库盘点时数的是「在库量」—— 货还在垛上，只是被下单占着；
     · 销售能挑的是「可用量」—— 别人占了的不能再卖第二遍。
   把这两件事混成一个数字，就会出现两个业务员同时把同一批货
   卖给两个客户的事故。
   ============================================================ */

export interface QtyLike { qtyIn: number; qtyOut: number; qtyLock: number }

/** 吨位统一保留三位小数：过磅单精度就是公斤级 */
const t = (n: number) => Number(n.toFixed(3));

/** 销售能挑的量 */
export const available = (l: QtyLike) => t(l.qtyIn - l.qtyOut - l.qtyLock);

/** 实际还在垛上的量（含被预留的） */
export const onHand = (l: Pick<QtyLike, 'qtyIn' | 'qtyOut'>) => t(l.qtyIn - l.qtyOut);

/** 浮点数比较容差：0.5 公斤以内视为相等，避免 0.1+0.2 这类误差误判超卖 */
export const EPS = 0.0005;

/** 这批货还能不能再挑 qty 吨 */
export const canTake = (l: QtyLike, qty: number) =>
  qty > 0 && qty <= available(l) + EPS;

/** 发货后这批是否该标记为已出清 */
export const isCleared = (l: Pick<QtyLike, 'qtyIn' | 'qtyOut'>) => onHand(l) <= EPS;
