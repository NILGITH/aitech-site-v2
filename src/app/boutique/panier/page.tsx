import Site from '@/components/Site'
import CartPage from '@/components/CartPage'
import { getOnlinePay, getProducts } from '@/lib/data'

export const revalidate = 60
export const metadata = { title: 'Mon panier' }

export default async function Page() {
  const [products, online] = await Promise.all([getProducts(), getOnlinePay()])
  return (
    <Site>
      <section className="section white">
        <div className="wrap stack" style={{ gap: 24 }}>
          <h1 className="h1-training">Mon panier</h1>
          <CartPage products={products} online={online.enabled} />
        </div>
      </section>
    </Site>
  )
}
