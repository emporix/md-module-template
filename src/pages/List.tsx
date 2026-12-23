import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { DataTable } from '@emporix/component-library'
import { useTranslation } from 'react-i18next'
import { listProductsCall, type Product } from '@emporix/api-calls/next'
import { useExtensionContext } from '../context/ExtensionContext'
import { getLocalizedText } from '../helpers/localized.helpers'
import styles from './List.module.scss'

const PRODUCT_LIST_FIELDS = 'id,code,name,description,productType,media'

const List = () => {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { token, tenant, language } = useExtensionContext()
  const [products, setProducts] = useState<Product[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState<Error | null>(null)

  const columns = useMemo(
    () => [
      {
        columnKey: 'code',
        field: 'code',
        header: t('productCode'),
      },
      {
        columnKey: 'name',
        header: t('productName'),
        body: (row: Product) => getLocalizedText(row.name, language),
      },
      {
        columnKey: 'description',
        header: t('productDescription'),
        body: (row: Product) => getLocalizedText(row.description, language),
      },
      {
        columnKey: 'productType',
        field: 'productType',
        header: t('productType'),
      },
    ],
    [language, t]
  )

  useEffect(() => {
    setError(null)
    setIsLoading(true)
    const load = async () => {
      try {
        const { values } = await listProductsCall(
          { fields: PRODUCT_LIST_FIELDS, withTotalCount: false },
          { tenant }
        )
        setProducts(values)
      } catch (err) {
        setError(err instanceof Error ? err : new Error(String(err)))
      } finally {
        setIsLoading(false)
      }
    }
    load()
  }, [token, tenant])

  if (error) {
    return (
      <div className={styles.page}>
        <h1 className={styles.title}>{t('products')}</h1>
        <p>Error: {error.message}</p>
      </div>
    )
  }

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>{t('products')}</h1>
      <DataTable
        value={products}
        dataKey="id"
        columns={columns}
        loading={isLoading}
        paginator={false}
        showFilter={false}
        onRowClick={(row) => {
          if (row.id) {
            navigate(row.id)
          }
        }}
      />
    </div>
  )
}

export default List
