'use client'
import { getCurrentDate, toLocalDateString } from '@/lib/date-utils'
import { fetchArchiveDaily, calculateGDDFromDaily, getSeasonalMultiplier } from '@/lib/gdd'
import { useState, useEffect, useCallback, useMemo, useRef, useId } from 'react'
import { supabase } from '@/lib/supabase'
import { Thermometer, Share2, Loader2, ExternalLink, Filter, BarChart3, Table, TrendingUp, Flower2, Users, CalendarDays } from 'lucide-react'
import Link from 'next/link'
import VegetationInfoModal from '@/components/shared/VegetationInfoModal'
import { useKeyEvents } from '@/components/research/KeyEventsOverlay'
import Button from '@/components/ui/Button'
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  Title,
  Tooltip,
  Legend,
} from 'chart.js'
import ChartDataLabels from 'chartjs-plugin-datalabels'
import { themeChartOptions, isDarkMode } from '@/lib/chart-theme'
import annotationPlugin from 'chartjs-plugin-annotation'
import KeyEventsTable from '@/components/research/KeyEventsTable'
import type { EventCurves } from '@/lib/key-event-annotations'
import { Bar, Line } from 'react-chartjs-2'

ChartJS.register(CategoryScale, LinearScale, BarElement, PointElement, LineElement, Title, Tooltip, Legend, ChartDataLabels, annotationPlugin)

interface GDDRecord {
  id: string
  apiary_id: string
  vegetation_type_id: string
  year: number
  start_date: string
  end_date: string | null
  gdd_value: number | null
  is_shared: boolean
  notes: string | null
  apiaries?: { name: string }
  dropdown_values?: { value: string }
}

interface CommunityGDDRecord {
  id: string
  vegetation_type_id: string
  year: number
  start_date: string
  end_date: string | null
  gdd_value: number | null
  vegetation_name: string | null
  city: string | null
  latitude: number
  longitude: number
}

interface GDDDataTabProps {
  userId: string
}

type ViewMode = 'table' | 'chart'
type ChartType = 'vegetation' | 'accumulation'

interface AccumulationDataPoint {
  date: string
  dayOfYear: number
  gdd: number
}

interface YearlyAccumulation {
  year: number
  data: AccumulationDataPoint[]
}

interface MonthlyTemperature {
  month: string
  avgTemp: number | null
}

interface YearlyMonthlyTemps {
  [year: number]: MonthlyTemperature[]
}

// Colors for different years in chart - ordered for maximum contrast between adjacent years
const YEAR_COLORS = [
  { bg: 'rgba(34, 197, 94, 0.8)', border: 'rgb(22, 163, 74)' },   // green
  { bg: 'rgba(249, 115, 22, 0.8)', border: 'rgb(234, 88, 12)' },  // orange
  { bg: 'rgba(59, 130, 246, 0.8)', border: 'rgb(37, 99, 235)' },  // blue
  { bg: 'rgba(168, 85, 247, 0.8)', border: 'rgb(147, 51, 234)' }, // purple
  { bg: 'rgba(236, 72, 153, 0.8)', border: 'rgb(219, 39, 119)' }, // pink
]

export default function GDDDataTab({ userId }: GDDDataTabProps) {
  // Ids that tie the filter labels to their controls (screen readers name each filter)
  const filterId = useId()
  const [records, setRecords] = useState<GDDRecord[]>([])
  const [loading, setLoading] = useState(true)
  const [viewMode, setViewMode] = useState<ViewMode>('chart')
  const [chartType, setChartType] = useState<ChartType>('accumulation')
  const [currentGDD, setCurrentGDD] = useState<number | null>(null)
  const [accumulationData, setAccumulationData] = useState<YearlyAccumulation[]>([])
  const [accumulationLoading, setAccumulationLoading] = useState(false)
  const [apiaryCoordsList, setApiaryCoordsList] = useState<{ id: string; latitude: number; longitude: number }[]>([])
  const [monthlyTemps, setMonthlyTemps] = useState<YearlyMonthlyTemps>({})
  const accumulationRequestRef = useRef(0)
  const monthlyRequestRef = useRef(0)
  const [showTemperature, setShowTemperature] = useState(true)
  const [showEvents, setShowEvents] = useState(false)

  // Vegetation info modal
  const [vegModalOpen, setVegModalOpen] = useState(false)
  const [vegModalName, setVegModalName] = useState('')
  const [vegModalTypeId, setVegModalTypeId] = useState('')

  // Filters
  const [selectedYears, setSelectedYears] = useState<number[]>([])
  const [selectedVegetation, setSelectedVegetation] = useState<string>('')
  const [selectedApiary, setSelectedApiary] = useState<string>('')
  const [periodFilter, setPeriodFilter] = useState<'all' | 'q1' | 'q2' | 'q3' | 'q4' | 'custom'>('all')
  const [selectedMonths, setSelectedMonths] = useState<number[]>([])

  const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
  // Get allowed months based on period filter
  const allowedMonths = useMemo(() => {
    const quarterMonths: Record<string, number[]> = {
      q1: [1, 2, 3],
      q2: [4, 5, 6],
      q3: [7, 8, 9],
      q4: [10, 11, 12],
    }
    if (periodFilter === 'all') return null // no filtering
    if (periodFilter === 'custom') return selectedMonths.length > 0 ? selectedMonths : null
    return quarterMonths[periodFilter] || null
  }, [periodFilter, selectedMonths])

  // Accumulation chart year selection (default: current year + 2 previous years)
  // Read once when the tab opens, so it stays one value for every render and memo below.
  const [currentYear] = useState(() => new Date().getFullYear())
  const availableAccumulationYears = [currentYear, currentYear - 1, currentYear - 2, currentYear - 3, currentYear - 4]
  const [selectedAccumulationYears, setSelectedAccumulationYears] = useState<number[]>([currentYear, currentYear - 1])

  // Community data
  const [communityRecords, setCommunityRecords] = useState<CommunityGDDRecord[]>([])
  const [showCommunityData, setShowCommunityData] = useState(false)
  const [loadingCommunity, setLoadingCommunity] = useState(false)

  const fetchRecords = useCallback(async () => {
    setLoading(true)
    try {
      const { data } = await supabase
        .from('gdd_records')
        .select(`
          *,
          apiaries(name),
          dropdown_values(value)
        `)
        .eq('user_id', userId)
        .order('year', { ascending: false })
        .order('start_date', { ascending: false })

      setRecords(data || [])
    } catch (error) {
      console.error('Error fetching GDD records:', error)
    } finally {
      setLoading(false)
    }
  }, [userId])

  useEffect(() => {
    fetchRecords()
  }, [fetchRecords])

  // Haversine distance calculation (km)
  const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number): number => {
    const R = 6371
    const dLat = (lat2 - lat1) * Math.PI / 180
    const dLon = (lon2 - lon1) * Math.PI / 180
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2)
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
    return R * c
  }

  // Fetch community (shared) GDD records within 20km of ANY user apiary
  const fetchCommunityData = useCallback(async () => {
    if (apiaryCoordsList.length === 0) {
      return
    }

    setLoadingCommunity(true)
    try {
      const { data, error } = await supabase.rpc('get_shared_gdd_records')

      if (error) {
        console.error('RPC error:', error)
        return
      }

      if (data) {
        // The database already returns only other beekeepers' records within 20 km of one of this
        // user's apiaries (C7b-22); the distance check stays as a harmless second filter
        const nearby = (data as CommunityGDDRecord[]).filter(record => {
          // Check if record is within 20km of ANY user apiary
          return apiaryCoordsList.some(apiary => {
            const distance = calculateDistance(
              Number(apiary.latitude),
              Number(apiary.longitude),
              Number(record.latitude),
              Number(record.longitude)
            )
            return distance <= 20
          })
        })
        setCommunityRecords(nearby)
      }
    } catch (error) {
      console.error('Error fetching community GDD data:', error)
    } finally {
      setLoadingCommunity(false)
    }
  }, [apiaryCoordsList])

  // Fetch community data when coords are available (for indicator), regardless of toggle
  useEffect(() => {
    if (apiaryCoordsList.length > 0) {
      fetchCommunityData()
    }
  }, [apiaryCoordsList, fetchCommunityData])

  // Fetch all apiary coordinates
  const fetchApiaryCoords = useCallback(async () => {
    try {
      const { data: apiaries } = await supabase
        .from('apiaries')
        .select('id, latitude, longitude')
        .eq('user_id', userId)
        .not('latitude', 'is', null)
        .not('longitude', 'is', null)

      if (apiaries && apiaries.length > 0) {
        const coords = apiaries
          .filter(a => a.latitude && a.longitude)
          .map(a => ({ id: a.id, latitude: a.latitude!, longitude: a.longitude! }))
        setApiaryCoordsList(coords)
      }
    } catch (err) {
      console.error('Failed to fetch apiary coordinates:', err)
    }
  }, [userId])

  useEffect(() => {
    fetchApiaryCoords()
  }, [fetchApiaryCoords])

  // Fetch current GDD when we have coordinates (use first apiary)
  useEffect(() => {
    if (apiaryCoordsList.length === 0) return

    const fetchCurrentGDD = async () => {
      try {
        const { latitude, longitude } = apiaryCoordsList[0]
        const today = new Date()
        const year = today.getFullYear()
        const janFirst = `${year}-01-01`
        const todayStr = toLocalDateString(today)

        const daily = await fetchArchiveDaily(latitude, longitude, janFirst, todayStr)
        // The shared formula (C7b-16)
        if (daily) setCurrentGDD(calculateGDDFromDaily(daily))
      } catch (err) {
        console.error('Failed to calculate current GDD:', err)
      }
    }

    fetchCurrentGDD()
  }, [apiaryCoordsList])

  // Fetch accumulation data for multiple years (use first apiary)
  const fetchAccumulationData = useCallback(async (yearsToFetch: number[]) => {
    if (apiaryCoordsList.length === 0 || yearsToFetch.length === 0) return

    const requestId = ++accumulationRequestRef.current
    setAccumulationLoading(true)
    try {
      const { latitude, longitude } = apiaryCoordsList[0]
      const currentYear = new Date().getFullYear()
      const todayDayOfYear = Math.floor((new Date().getTime() - new Date(currentYear, 0, 0).getTime()) / 86400000)

      const results: YearlyAccumulation[] = []

      // All years at once; a year another chart already asked for comes from the shared cache.
      const dailies = await Promise.all(yearsToFetch.map(year =>
        fetchArchiveDaily(latitude, longitude, `${year}-01-01`, year === currentYear ? getCurrentDate() : `${year}-12-31`)))
      if (requestId !== accumulationRequestRef.current) return

      for (const [index, year] of yearsToFetch.entries()) {
        const isCurrentYear = year === currentYear
        const daily = dailies[index]

        if (daily) {
          const data = { daily }
          {
            let cumulativeGDD = 0
            const dataPoints: AccumulationDataPoint[] = []

            for (let i = 0; i < data.daily.temperature_2m_max.length; i++) {
              const tMax = data.daily.temperature_2m_max[i]
              const tMin = data.daily.temperature_2m_min[i]
              const dateStr = data.daily.time[i]

              if (tMax !== null && tMin !== null && dateStr) {
                const avgTemp = (tMax + tMin) / 2
                if (avgTemp > 0) {
                  // Month straight from "YYYY-MM-DD": new Date() reads it as UTC midnight (C7b-16)
                  cumulativeGDD += avgTemp * getSeasonalMultiplier(parseInt(dateStr.slice(5, 7), 10))
                }

                const dayOfYear = Math.floor((new Date(dateStr).getTime() - new Date(year, 0, 0).getTime()) / 86400000)

                // For past years, only include up to same day as current year for fair comparison
                if (!isCurrentYear && dayOfYear > todayDayOfYear) continue

                dataPoints.push({
                  date: dateStr,
                  dayOfYear,
                  gdd: Math.round(cumulativeGDD * 10) / 10,
                })
              }
            }

            results.push({ year, data: dataPoints })
          }
        }
      }

      setAccumulationData(results.sort((a, b) => a.year - b.year))
    } catch (err) {
      console.error('Failed to fetch accumulation data:', err)
    } finally {
      if (requestId === accumulationRequestRef.current) setAccumulationLoading(false)
    }
  }, [apiaryCoordsList])

  // Fetch accumulation data when years change or chart type switches
  useEffect(() => {
    if (chartType !== 'accumulation' || apiaryCoordsList.length === 0) return
    if (selectedAccumulationYears.length === 0) {
      // Clear the chart, and retire any load still running so its lines can't land after it
      // (C7b-18, C7b-06). The old lines used to stay, and "Select at least one year" never showed.
      accumulationRequestRef.current++
      setAccumulationData([])
      setAccumulationLoading(false)
      return
    }
    fetchAccumulationData(selectedAccumulationYears)
  }, [chartType, apiaryCoordsList, selectedAccumulationYears, fetchAccumulationData])

  // Fetch monthly temperatures for selected years (for phenology chart, use first apiary)
  const fetchMonthlyTemps = useCallback(async (yearsToFetch: number[]) => {
    if (apiaryCoordsList.length === 0 || yearsToFetch.length === 0) return

    const requestId = ++monthlyRequestRef.current
    try {
      const { latitude, longitude } = apiaryCoordsList[0]
      const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
      const today = new Date()
      const currentYear = today.getFullYear()
      const results: YearlyMonthlyTemps = {}

      // All years at once, from the shared cache where another chart already asked.
      const dailies = await Promise.all(yearsToFetch.map(year =>
        fetchArchiveDaily(latitude, longitude, `${year}-01-01`, year === currentYear ? toLocalDateString(today) : `${year}-12-31`)))
      // A newer call (more years selected) may have started meanwhile; only it may set state.
      if (requestId !== monthlyRequestRef.current) return

      for (const [index, year] of yearsToFetch.entries()) {
        const daily = dailies[index]

        if (daily) {
          const tempData = { daily }
          {
            const monthlyData: { sum: number; count: number }[] = Array(12).fill(null).map(() => ({ sum: 0, count: 0 }))

            for (let i = 0; i < tempData.daily.time.length; i++) {
              const date = new Date(tempData.daily.time[i])
              const month = date.getMonth()
              const tMax = tempData.daily.temperature_2m_max[i]
              const tMin = tempData.daily.temperature_2m_min[i]
              // Days without data (the archive lags a few days) are skipped: counting them as 0 °C
              // pulled the current month's average down (C7b-01).
              if (tMax === null || tMin === null) continue
              const avgTemp = (tMax + tMin) / 2
              monthlyData[month].sum += avgTemp
              monthlyData[month].count++
            }

            results[year] = monthlyData.map((data, idx) => ({
              month: monthNames[idx],
              avgTemp: data.count > 0 ? Math.round((data.sum / data.count) * 10) / 10 : null
            }))
          }
        }
      }
      setMonthlyTemps(results)
    } catch (err) {
      console.error('Failed to fetch monthly temps:', err)
    }
  }, [apiaryCoordsList])

  // Fetch temps when we have coords - combine all needed years
  useEffect(() => {
    if (apiaryCoordsList.length === 0) return
    // Combine selectedYears (for phenology) and selectedAccumulationYears (for accumulation chart)
    const allYears = [...new Set([...selectedYears, ...selectedAccumulationYears])]
    if (allYears.length > 0) {
      fetchMonthlyTemps(allYears)
    }
  }, [apiaryCoordsList, selectedYears, selectedAccumulationYears, fetchMonthlyTemps])

  // Extract unique values for filters (from both user and community records)
  const { years, vegetationTypes, apiaries } = useMemo(() => {
    const yearsSet = new Set<number>()
    const vegSet = new Set<string>()
    const apiarySet = new Set<string>()

    records.forEach(r => {
      yearsSet.add(r.year)
      if (r.dropdown_values?.value) vegSet.add(r.dropdown_values.value)
      if (r.apiaries?.name) apiarySet.add(r.apiaries.name)
    })

    // Also include community record years when available
    if (showCommunityData) {
      communityRecords.forEach(r => {
        yearsSet.add(r.year)
        if (r.vegetation_name) vegSet.add(r.vegetation_name)
      })
    }

    return {
      years: Array.from(yearsSet).sort((a, b) => b - a),
      vegetationTypes: Array.from(vegSet).sort(),
      apiaries: Array.from(apiarySet).sort(),
    }
  }, [records, communityRecords, showCommunityData])

  // Initialize selected years when data loads - select ALL years by default
  // Also update when community data adds new years and user has no records
  useEffect(() => {
    if (years.length > 0 && selectedYears.length === 0) {
      setSelectedYears([...years]) // Select all years for comparison
    }
    // If user has no records but community data adds years, update selection
    if (records.length === 0 && communityRecords.length > 0 && years.length > 0) {
      setSelectedYears(prev => {
        // Add any new years from community data
        const newYears = years.filter(y => !prev.includes(y))
        return newYears.length > 0 ? [...prev, ...newYears] : prev
      })
    }
  }, [years, selectedYears.length, records.length, communityRecords.length])

  // Filter records
  const filteredRecords = useMemo(() => {
    return records.filter(r => {
      if (selectedYears.length > 0 && !selectedYears.includes(r.year)) return false
      if (selectedVegetation && r.dropdown_values?.value !== selectedVegetation) return false
      if (selectedApiary && r.apiaries?.name !== selectedApiary) return false
      if (allowedMonths && r.start_date) {
        const month = new Date(r.start_date).getMonth() + 1
        if (!allowedMonths.includes(month)) return false
      }
      return true
    })
  }, [records, selectedYears, selectedVegetation, selectedApiary, allowedMonths])

  // Filter community records (same year/vegetation filters, no apiary filter since it's "nearby")
  const filteredCommunityRecords = useMemo(() => {
    if (!showCommunityData) return []
    return communityRecords.filter(r => {
      if (selectedYears.length > 0 && !selectedYears.includes(r.year)) return false
      if (selectedVegetation && r.vegetation_name !== selectedVegetation) return false
      if (allowedMonths && r.start_date) {
        const month = new Date(r.start_date).getMonth() + 1
        if (!allowedMonths.includes(month)) return false
      }
      return true
    })
  }, [communityRecords, showCommunityData, selectedYears, selectedVegetation, allowedMonths])

  // Prepare chart data - group by vegetation, compare years
  const { chartData, dateMap } = useMemo(() => {
    // Get all vegetation types from user's records
    const userVegTypes = [...new Set(filteredRecords.map(r => r.dropdown_values?.value).filter(Boolean))] as string[]

    // Add community vegetation types if enabled
    const communityVegTypes = showCommunityData
      ? [...new Set(filteredCommunityRecords.map(r => r.vegetation_name).filter(Boolean))] as string[]
      : []

    // Combine and deduplicate
    const vegTypes = [...new Set([...userVegTypes, ...communityVegTypes])]

    // Sort vegetation types by their minimum GDD value (lowest first = earliest bloom)
    vegTypes.sort((a, b) => {
      const aUserRecords = filteredRecords.filter(r => r.dropdown_values?.value === a && r.gdd_value !== null)
      const aCommunityRecords = filteredCommunityRecords.filter(r => r.vegetation_name === a && r.gdd_value !== null)
      const bUserRecords = filteredRecords.filter(r => r.dropdown_values?.value === b && r.gdd_value !== null)
      const bCommunityRecords = filteredCommunityRecords.filter(r => r.vegetation_name === b && r.gdd_value !== null)

      const aAllGdd = [...aUserRecords.map(r => Number(r.gdd_value)), ...aCommunityRecords.map(r => Number(r.gdd_value))]
      const bAllGdd = [...bUserRecords.map(r => Number(r.gdd_value)), ...bCommunityRecords.map(r => Number(r.gdd_value))]

      const aMin = aAllGdd.length > 0 ? Math.min(...aAllGdd) : Infinity
      const bMin = bAllGdd.length > 0 ? Math.min(...bAllGdd) : Infinity
      return aMin - bMin
    })

    // Get years from user data
    const userYears = [...new Set(filteredRecords.map(r => r.year))]
    // Get years from community data if enabled
    const communityYears = showCommunityData
      ? [...new Set(filteredCommunityRecords.map(r => r.year))]
      : []
    // Combine and sort
    const chartYears = [...new Set([...userYears, ...communityYears])].sort((a, b) => a - b)

    // Create a map of datasetIndex-vegIndex -> date for the datalabels formatter
    // Build dates map first by iterating all records
    const dates: Record<string, string> = {}

    filteredRecords.forEach(record => {
      if (record.start_date && record.dropdown_values?.value) {
        const yearIdx = chartYears.indexOf(Number(record.year))
        const vegIdx = vegTypes.indexOf(record.dropdown_values.value)
        if (yearIdx !== -1 && vegIdx !== -1) {
          const date = new Date(record.start_date)
          const day = date.getDate()
          const month = date.toLocaleDateString('en-GB', { month: 'short' })
          dates[`${yearIdx}-${vegIdx}`] = `${day} ${month}`
        }
      }
    })

    // User's datasets
    const userDatasets = chartYears.map((year, idx) => {
      const colorIdx = idx % YEAR_COLORS.length
      return {
        label: String(year),
        data: vegTypes.map((veg) => {
          const record = filteredRecords.find(r => r.dropdown_values?.value === veg && Number(r.year) === year)
          // Parse gdd_value as number (comes as string from NUMERIC type)
          return record?.gdd_value !== null && record?.gdd_value !== undefined
            ? Number(record.gdd_value)
            : null
        }),
        backgroundColor: YEAR_COLORS[colorIdx].bg,
        borderColor: YEAR_COLORS[colorIdx].border,
        borderWidth: 1,
      }
    })

    // Community datasets (lighter, with pattern) - only if toggle is on
    const communityDatasets = showCommunityData ? chartYears.map((year, idx) => {
      const colorIdx = idx % YEAR_COLORS.length
      // Make community bars lighter/more transparent
      const bgColor = YEAR_COLORS[colorIdx].bg.replace('0.8', '0.3')
      return {
        label: `${year} (nearby)`,
        data: vegTypes.map((veg) => {
          // Get average GDD from community records for this veg/year
          const communityRecs = filteredCommunityRecords.filter(
            r => r.vegetation_name === veg && Number(r.year) === year && r.gdd_value !== null
          )
          if (communityRecs.length === 0) return null
          const avg = communityRecs.reduce((sum, r) => sum + Number(r.gdd_value), 0) / communityRecs.length
          return Math.round(avg * 10) / 10
        }),
        backgroundColor: bgColor,
        borderColor: YEAR_COLORS[colorIdx].border,
        borderWidth: 1,
        borderDash: [5, 5],
      }
    }).filter(ds => ds.data.some(v => v !== null)) : [] // Only include if has data

    return {
      chartData: {
        labels: vegTypes,
        datasets: [...userDatasets, ...communityDatasets],
      },
      dateMap: dates,
    }
  }, [filteredRecords, filteredCommunityRecords, showCommunityData])

  // Chart text at 14px with dark-mode colours (C7b-24)
  const isDark = isDarkMode()

  const chartOptions = useMemo(() => themeChartOptions({
    responsive: true,
    maintainAspectRatio: false,
    plugins: {
      legend: {
        position: 'top' as const,
      },
      title: {
        display: true,
        text: 'Phenology - GDD at First Bloom',
      },
      tooltip: {
        callbacks: {
          label: (context: { dataset: { label?: string }; parsed: { y: number | null } }) => {
            const value = context.parsed.y
            return `${context.dataset.label}: ${value !== null ? value + ' GDD' : 'No data'}`
          },
        },
      },
      datalabels: {
        anchor: 'end' as const,
        align: 'top' as const,
        formatter: (value: number | null, context: { datasetIndex: number; dataIndex: number }) => {
          if (value === null) return ''
          const date = dateMap[`${context.datasetIndex}-${context.dataIndex}`]
          return date ? `${value.toFixed(1)}\n${date}` : value.toFixed(1)
        },
        font: {
          weight: 'bold' as const,
        },
        // 'auto' hides a two-line label that would overlap its neighbour at the larger size
        display: 'auto' as const,
        // Keep the larger labels inside the chart rather than cut off above the tallest bar
        clamp: true,
        textAlign: 'center' as const,
      },
    },
    scales: {
      y: {
        beginAtZero: true,
        title: {
          display: true,
          text: 'GDD (Growing Degree Days)',
        },
      },
      x: {
        title: {
          display: !showTemperature, // Hide when temp chart visible (redundant)
          text: 'Vegetation Type',
        },
      },
    },
  }, isDark), [dateMap, showTemperature, isDark])

  // Chart year order for event annotations colour matching
  const gddChartYearOrder = useMemo(() =>
    [...selectedAccumulationYears].sort((a, b) => a - b),
    [selectedAccumulationYears]
  )

  // Each year's daily curve: events become numbered markers on their own year's curve (GDD at the event's date)
  const eventCurves = useMemo<EventCurves>(
    () => Object.fromEntries(accumulationData.map(d => [d.year, d.data])),
    [accumulationData]
  )
  // Table columns: the selected years the chart actually drew
  const eventYears = useMemo(
    () => gddChartYearOrder.filter(y => accumulationData.some(d => d.year === y)),
    [gddChartYearOrder, accumulationData]
  )

  // Key events overlay (hook must be called unconditionally)
  const keyEvents = useKeyEvents({
    userId,
    apiaryId: apiaryCoordsList[0]?.id,
    selectedYears: selectedAccumulationYears,
    chartYearOrder: gddChartYearOrder,
    curves: eventCurves,
  })

  // Accumulation chart data
  const accumulationChartData = useMemo(() => {
    // Create labels for days of year (simplified to show months)
    const monthLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

    // Create x-axis labels based on day of year (1-365)
    // We'll use every 15th day for cleaner display
    const labels: string[] = []
    const dayNumbers: number[] = []
    for (let day = 1; day <= 365; day += 7) {
      const month = new Date(2024, 0, day).getMonth() // Use 2024 as reference year
      // The first weekly tick of each month carries its name (a tick rarely falls on the 1st)
      const prevMonth = day === 1 ? -1 : new Date(2024, 0, day - 7).getMonth()
      labels.push(month !== prevMonth ? monthLabels[month] : '')
      dayNumbers.push(day)
    }

    const datasets = accumulationData.map((yearData, idx) => {
      const colorIdx = idx % YEAR_COLORS.length
      const isCurrentYear = yearData.year === currentYear

      // Get the max day of year in this dataset
      const maxDayInData = yearData.data.length > 0
        ? Math.max(...yearData.data.map(d => d.dayOfYear))
        : 0

      // Map data points to chart x-axis positions
      const chartData = dayNumbers.map(dayNum => {
        // Don't show data beyond what we have
        if (dayNum > maxDayInData) return null

        const point = yearData.data.find(d => d.dayOfYear === dayNum)
        if (point) return point.gdd

        // Only interpolate within the data range
        const nearest = yearData.data.reduce((prev, curr) =>
          Math.abs(curr.dayOfYear - dayNum) < Math.abs(prev.dayOfYear - dayNum) ? curr : prev
        , yearData.data[0])
        return nearest?.gdd ?? null
      })

      return {
        label: `${yearData.year}${isCurrentYear ? ' (Current)' : ''}`,
        data: chartData,
        borderColor: YEAR_COLORS[colorIdx].border,
        backgroundColor: YEAR_COLORS[colorIdx].bg,
        borderWidth: isCurrentYear ? 3 : 2,
        pointRadius: 0,
        pointHoverRadius: 4,
        tension: 0.3,
        fill: false,
        spanGaps: false,
        yAxisID: 'y',
      }
    })

    // Add monthly temperature dataset if enabled (use current year's data for accumulation chart)
    const currentYearTemps = monthlyTemps[currentYear] || []
    if (showTemperature && currentYearTemps.length > 0) {
      // Place one temperature point per month at the nearest sampled day to mid-month.
      const tempData: Array<number | null> = Array(dayNumbers.length).fill(null)

      currentYearTemps.forEach((temp, monthIdx) => {
        if (temp.avgTemp === null) return

        let targetIndex = -1
        let bestDistance = Number.POSITIVE_INFINITY

        dayNumbers.forEach((dayNum, idx) => {
          const date = new Date(2024, 0, dayNum)
          if (date.getMonth() !== monthIdx) return

          const distanceToMidMonth = Math.abs(date.getDate() - 15)
          if (distanceToMidMonth < bestDistance) {
            bestDistance = distanceToMidMonth
            targetIndex = idx
          }
        })

        if (targetIndex >= 0) {
          tempData[targetIndex] = temp.avgTemp
        }
      })

      datasets.push({
        label: 'Avg Temp (°C)',
        data: tempData,
        borderColor: 'rgba(239, 68, 68, 0.8)',
        backgroundColor: 'rgba(239, 68, 68, 0.3)',
        borderWidth: 2,
        pointRadius: 5,
        pointHoverRadius: 7,
        tension: 0.4,
        fill: false,
        spanGaps: true,
        yAxisID: 'y1',
      } as typeof datasets[0])
    }

    return {
      labels,
      datasets,
    }
  }, [accumulationData, currentYear, showTemperature, monthlyTemps])

  // Check if we have temperature data for any year
  const hasMonthlyTemps = Object.keys(monthlyTemps).length > 0

  const accumulationChartOptions = useMemo(() => themeChartOptions({
    responsive: true,
    maintainAspectRatio: false,
    interaction: {
      mode: 'index' as const,
      intersect: false,
    },
    plugins: {
      legend: {
        position: 'top' as const,
      },
      title: {
        display: true,
        text: 'GDD Accumulation Over Time',
      },
      tooltip: {
        callbacks: {
          label: (context: { dataset: { label?: string; yAxisID?: string }; parsed: { y: number | null } }) => {
            const value = context.parsed.y
            if (context.dataset.yAxisID === 'y1') {
              return `${context.dataset.label}: ${value !== null ? value.toFixed(1) + '°C' : 'No data'}`
            }
            return `${context.dataset.label}: ${value !== null ? Math.round(value) + ' GDD' : 'No data'}`
          },
        },
      },
      datalabels: {
        display: false,
      },
      ...(showEvents ? { annotation: { annotations: keyEvents.annotations } } : {}),
    },
    scales: {
      y: {
        type: 'linear' as const,
        display: true,
        position: 'left' as const,
        beginAtZero: true,
        title: {
          display: true,
          text: 'Accumulated GDD',
        },
      },
      y1: {
        type: 'linear' as const,
        display: showTemperature && hasMonthlyTemps,
        position: 'right' as const,
        title: {
          display: true,
          text: 'Avg Temp (°C)',
          color: 'rgb(239, 68, 68)',
        },
        grid: {
          drawOnChartArea: false,
        },
        ticks: {
          color: 'rgb(239, 68, 68)',
        },
      },
      x: {
        title: {
          display: true,
          text: 'Month',
        },
        ticks: {
          maxRotation: 0,
        },
      },
    },
  }, isDark), [showTemperature, hasMonthlyTemps, showEvents, keyEvents.annotations, isDark])

  const toggleYear = (year: number) => {
    setSelectedYears(prev =>
      prev.includes(year)
        ? prev.filter(y => y !== year)
        : [...prev, year]
    )
  }

  const toggleAccumulationYear = (year: number) => {
    setSelectedAccumulationYears(prev =>
      prev.includes(year)
        ? prev.filter(y => y !== year)
        : [...prev, year]
    )
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="animate-spin text-forest-600" size={32} />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3">
          <Thermometer size={24} className="text-forest-600 dark:text-forest-400" />
          <h2 className="text-xl font-semibold text-foreground">GDD Data</h2>
        </div>
        <div className="flex items-center gap-2">
          {/* View Toggle */}
          <div className="flex rounded-lg border border-border overflow-hidden">
            <Button
              onClick={() => setViewMode('chart')}
              className={`px-3 py-1.5 text-sm flex items-center gap-1.5 transition-colors ${
                viewMode === 'chart'
                  ? 'bg-forest-600 text-white'
                  : 'bg-surface text-text-secondary hover:bg-surface-elevated'
              }`}
            >
              <BarChart3 size={16} />
              Chart
            </Button>
            <Button
              onClick={() => setViewMode('table')}
              className={`px-3 py-1.5 text-sm flex items-center gap-1.5 transition-colors ${
                viewMode === 'table'
                  ? 'bg-forest-600 text-white'
                  : 'bg-surface text-text-secondary hover:bg-surface-elevated'
              }`}
            >
              <Table size={16} />
              Table
            </Button>
          </div>
          <Link
            href="/dashboard/tools?section=gdd"
            className="flex min-h-12 items-center gap-2 px-4 py-2 text-sm bg-forest-600 text-white rounded-lg hover:bg-forest-700 transition-colors"
          >
            <ExternalLink size={16} />
            Add Records
          </Link>
          {/* Community Data Toggle - always show if user has apiary with coords */}
          {apiaryCoordsList.length > 0 && (
            <Button
              onClick={() => setShowCommunityData(!showCommunityData)}
              disabled={loadingCommunity}
              className={`relative flex items-center gap-2 px-4 py-2 text-sm rounded-lg transition-colors ${
                showCommunityData
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-300'
                  : 'bg-surface-secondary text-text-secondary hover:bg-surface-elevated'
              }`}
              title="Show bloom data shared by nearby beekeepers (within 20km)"
            >
              {/* Pulsing indicator when data available but toggle off */}
              {!showCommunityData && !loadingCommunity && communityRecords.length > 0 && (
                <span className="absolute -top-1 -right-1 flex h-3 w-3">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-3 w-3 bg-amber-500"></span>
                </span>
              )}
              {loadingCommunity ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <Users size={16} />
              )}
              <span>Nearby Data</span>
              {showCommunityData && communityRecords.length > 0 && (
                <span className="px-1.5 py-0.5 text-sm bg-amber-200 dark:bg-amber-800 rounded-full">
                  {communityRecords.length}
                </span>
              )}
            </Button>
          )}
        </div>
      </div>

      {/* Filters - only show for vegetation chart and table views when data exists */}
      {(records.length > 0 || communityRecords.length > 0) && (viewMode === 'table' || (viewMode === 'chart' && chartType === 'vegetation')) && (
        <div className="bg-surface dark:bg-surface rounded-lg border border-border p-4">
          <div className="flex items-center gap-2 mb-3">
            <Filter size={16} className="text-text-secondary" />
            <span className="text-sm font-medium text-foreground">Filters</span>
          </div>

          <div className="flex flex-wrap gap-4">
            {/* Year Filter - Multi-select chips */}
            <div className="space-y-1.5">
              <span id={`${filterId}-years`} className="block text-sm text-text-secondary">Years (compare)</span>
              <div role="group" aria-labelledby={`${filterId}-years`} className="flex flex-wrap gap-1.5">
                {years.map(year => (
                  <Button
                    key={year}
                    onClick={() => toggleYear(year)}
                    className={`px-3 py-1 text-sm rounded-full transition-colors ${
                      selectedYears.includes(year)
                        ? 'bg-forest-600 text-white'
                        : 'bg-surface-secondary text-text-secondary hover:bg-surface-elevated'
                    }`}
                  >
                    {year}
                  </Button>
                ))}
              </div>
            </div>

            {/* Vegetation Filter */}
            <div className="space-y-1.5 max-w-full">
              <label htmlFor={`${filterId}-vegetation`} className="block text-sm text-text-secondary">Vegetation</label>
              <select
                id={`${filterId}-vegetation`}
                value={selectedVegetation}
                onChange={(e) => setSelectedVegetation(e.target.value)}
                className="min-h-12 max-w-full px-3 py-1.5 text-base border border-border rounded-lg bg-surface dark:bg-surface-elevated text-foreground"
              >
                <option value="">All vegetation</option>
                {vegetationTypes.map(veg => (
                  <option key={veg} value={veg}>{veg}</option>
                ))}
              </select>
            </div>

            {/* Apiary Filter */}
            <div className="space-y-1.5 max-w-full">
              <label htmlFor={`${filterId}-apiary`} className="block text-sm text-text-secondary">Apiary</label>
              <select
                id={`${filterId}-apiary`}
                value={selectedApiary}
                onChange={(e) => setSelectedApiary(e.target.value)}
                className="min-h-12 max-w-full px-3 py-1.5 text-base border border-border rounded-lg bg-surface dark:bg-surface-elevated text-foreground"
              >
                <option value="">All apiaries</option>
                {apiaries.map(api => (
                  <option key={api} value={api}>{api}</option>
                ))}
              </select>
            </div>

            {/* Period Filter */}
            {viewMode === 'chart' && chartType === 'vegetation' && (
              <div className="space-y-1.5">
                <span id={`${filterId}-period`} className="block text-sm text-text-secondary">Period</span>
                <div role="group" aria-labelledby={`${filterId}-period`} className="flex flex-wrap gap-1.5">
                  {([['all', 'All'], ['q1', 'Q1'], ['q2', 'Q2'], ['q3', 'Q3'], ['q4', 'Q4'], ['custom', 'Custom']] as const).map(([key, label]) => (
                    <Button
                      key={key}
                      onClick={() => setPeriodFilter(key)}
                      className={`px-3 py-1 text-sm rounded-full transition-colors ${
                        periodFilter === key
                          ? 'bg-forest-600 text-white'
                          : 'bg-surface-secondary text-text-secondary hover:bg-surface-elevated'
                      }`}
                    >
                      {label}
                    </Button>
                  ))}
                </div>
                {periodFilter === 'custom' && (
                  <div className="flex flex-wrap gap-1 mt-1">
                    {MONTH_LABELS.map((label, idx) => {
                      const month = idx + 1
                      return (
                        <Button
                          key={month}
                          onClick={() => setSelectedMonths(prev =>
                            prev.includes(month) ? prev.filter(m => m !== month) : [...prev, month]
                          )}
                          className={`min-w-12 px-2 py-0.5 text-sm rounded-full transition-colors ${
                            selectedMonths.includes(month)
                              ? 'bg-forest-600 text-white'
                              : 'bg-surface-secondary text-text-secondary hover:bg-surface-elevated'
                          }`}
                        >
                          {label}
                        </Button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Clear Filters */}
            {(selectedYears.length !== years.length || selectedVegetation || selectedApiary || periodFilter !== 'all') && (
              <Button
                onClick={() => {
                  setSelectedYears([...years]) // Reset to all years
                  setSelectedVegetation('')
                  setSelectedApiary('')
                  setPeriodFilter('all')
                  setSelectedMonths([])
                }}
                className="self-end px-3 py-1.5 text-sm text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors"
              >
                Reset
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Chart View */}
      {viewMode === 'chart' && (
        <div className="bg-surface dark:bg-surface rounded-lg border border-border p-4">
          {/* Chart Type Toggle */}
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex rounded-lg border border-border overflow-hidden">
              <Button
                onClick={() => setChartType('accumulation')}
                className={`px-3 py-1.5 text-sm flex items-center gap-1.5 transition-colors ${
                  chartType === 'accumulation'
                    ? 'bg-forest-600 text-white'
                    : 'bg-surface text-text-secondary hover:bg-surface-elevated'
                }`}
              >
                <TrendingUp size={16} />
                Accumulation
              </Button>
              <Button
                onClick={() => setChartType('vegetation')}
                className={`px-3 py-1.5 text-sm flex items-center gap-1.5 transition-colors ${
                  chartType === 'vegetation'
                    ? 'bg-forest-600 text-white'
                    : 'bg-surface text-text-secondary hover:bg-surface-elevated'
                }`}
              >
                <Flower2 size={16} />
                Phenology
              </Button>
            </div>

            {/* Temperature toggle for phenology chart */}
            {chartType === 'vegetation' && apiaryCoordsList.length > 0 && (
              <Button
                onClick={() => setShowTemperature(!showTemperature)}
                className={`px-2 py-0.5 text-sm rounded-full transition-colors flex items-center gap-1 ${
                  showTemperature
                    ? 'bg-red-700 text-white'
                    : 'bg-surface-secondary text-text-secondary hover:bg-surface-elevated'
                }`}
                title="Toggle monthly temperature chart"
              >
                <Thermometer size={12} />
                Temp
              </Button>
            )}

            {/* Year selector and temperature toggle for accumulation chart */}
            {chartType === 'accumulation' && apiaryCoordsList.length > 0 && (
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-text-secondary">Years:</span>
                  {availableAccumulationYears.map(year => (
                    <Button
                      key={year}
                      onClick={() => toggleAccumulationYear(year)}
                      className={`px-2 py-0.5 text-sm rounded-full transition-colors ${
                        selectedAccumulationYears.includes(year)
                          ? 'bg-forest-600 text-white'
                          : 'bg-surface-secondary text-text-secondary hover:bg-surface-elevated'
                      }`}
                    >
                      {year}
                    </Button>
                  ))}
                </div>
                <Button
                  onClick={() => setShowTemperature(!showTemperature)}
                  className={`px-2 py-0.5 text-sm rounded-full transition-colors flex items-center gap-1 ${
                    showTemperature
                      ? 'bg-red-700 text-white'
                      : 'bg-surface-secondary text-text-secondary hover:bg-surface-elevated'
                  }`}
                  title="Toggle average monthly temperature"
                >
                  <Thermometer size={12} />
                  Temp
                </Button>
                <Button
                  onClick={() => setShowEvents(!showEvents)}
                  className={`px-2 py-0.5 text-sm rounded-full transition-colors flex items-center gap-1 ${
                    showEvents
                      ? 'bg-amber-500 text-white'
                      : 'bg-surface-secondary text-text-secondary hover:bg-surface-elevated'
                  }`}
                  title="Toggle key events overlay"
                >
                  <CalendarDays size={12} />
                  Events
                </Button>
              </div>
            )}
          </div>

          {/* Accumulation Chart */}
          {chartType === 'accumulation' && (
            <>
              {apiaryCoordsList.length === 0 ? (
                <div className="h-80 flex items-center justify-center text-text-secondary">
                  <p>No apiary with GPS coordinates found. Add coordinates to an apiary to see GDD accumulation.</p>
                </div>
              ) : accumulationLoading ? (
                <div className="h-80 flex items-center justify-center">
                  <Loader2 className="animate-spin text-forest-600" size={32} />
                </div>
              ) : accumulationData.length === 0 ? (
                <div className="h-80 flex items-center justify-center text-text-secondary">
                  <p>Select at least one year to compare</p>
                </div>
              ) : (
                <div className="h-80">
                  <Line data={accumulationChartData} options={accumulationChartOptions} />
                </div>
              )}
              <div className="mt-3 text-center">
                <p className="text-sm text-text-tertiary">
                  Compare how GDD accumulates throughout the year. Each line shows cumulative GDD from Jan 1.
                  {currentGDD !== null && ` Current year: ${currentGDD} GDD as of today.`}
                </p>
                {showEvents && keyEvents.markers.length > 0 && (
                  <p className="mt-1 text-sm text-text-tertiary">
                    A flat line between the same event in different years means it came at the same warmth (GDD), whatever the date.
                  </p>
                )}
              </div>

              {/* Key events: by type and year (the markers' numbers), then add, edit and delete */}
              {showEvents && (
                <div className="mt-4 pt-4 border-t border-border space-y-4">
                  <KeyEventsTable
                    events={keyEvents.markers}
                    years={eventYears}
                    chartYearOrder={gddChartYearOrder}
                    curves={eventCurves}
                    typeNumbers={keyEvents.typeNumbers}
                  />
                  {keyEvents.panel}
                </div>
              )}
            </>
          )}

          {/* Vegetation Bar Chart */}
          {chartType === 'vegetation' && (
            <>
              {filteredRecords.length > 0 || filteredCommunityRecords.length > 0 ? (
                <div className="h-80">
                  <Bar data={chartData} options={chartOptions} />
                </div>
              ) : (
                <div className="h-80 flex items-center justify-center text-text-secondary">
                  <p>No bloom GDD records found. Add records in the GDD Tracker tool.</p>
                </div>
              )}
              {/* Hide description when temp chart visible to save space */}
              {!showTemperature && (
                <div className="mt-3 text-center">
                  <p className="text-sm text-text-tertiary">
                    Compare GDD values across years to see how bloom timing varies. Lower GDD = earlier bloom.
                  </p>
                </div>
              )}

              {/* Monthly Temperature Chart */}
              {showTemperature && hasMonthlyTemps && (
                <div className="mt-2 pt-2 border-t border-border">
                  <h4 className="text-sm font-medium text-foreground mb-1 flex items-center gap-1.5">
                    <Thermometer size={14} className="text-red-500" />
                    Avg Monthly Temps ({selectedYears.slice().sort((a, b) => a - b).join(', ')})
                  </h4>
                  <div className="h-40">
                    <Bar
                      data={{
                        labels: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
                        datasets: selectedYears.slice().sort((a, b) => a - b).map((year, idx) => {
                          const yearTemps = monthlyTemps[year] || []
                          const colorIdx = idx % YEAR_COLORS.length
                          return {
                            label: String(year),
                            data: yearTemps.map(t => t.avgTemp),
                            backgroundColor: YEAR_COLORS[colorIdx].bg,
                            borderColor: YEAR_COLORS[colorIdx].border,
                            borderWidth: 1,
                          }
                        }),
                      }}
                      options={themeChartOptions({
                        responsive: true,
                        maintainAspectRatio: false,
                        plugins: {
                          legend: {
                            display: selectedYears.length > 1,
                            position: 'top' as const,
                          },
                          datalabels: {
                            display: selectedYears.length === 1,
                            anchor: 'end' as const,
                            align: 'top' as const,
                            formatter: (value: number | null) => value !== null ? `${value}°` : '',
                          },
                        },
                        scales: {
                          y: {
                            beginAtZero: true,
                            title: { display: true, text: '°C' },
                          },
                          x: {},
                        },
                      }, isDark)}
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Table View */}
      {viewMode === 'table' && filteredRecords.length > 0 && (
        <div className="bg-surface dark:bg-surface rounded-lg border border-border overflow-hidden">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-surface-secondary border-b border-border">
                  <th className="text-left p-3 text-sm font-semibold text-foreground">Year</th>
                  <th className="text-left p-3 text-sm font-semibold text-foreground">Apiary</th>
                  <th className="text-left p-3 text-sm font-semibold text-foreground">Vegetation</th>
                  <th className="text-left p-3 text-sm font-semibold text-foreground">Bloom Date</th>
                  <th className="text-left p-3 text-sm font-semibold text-foreground">End Date</th>
                  <th className="text-right p-3 text-sm font-semibold text-foreground">GDD</th>
                  <th className="text-center p-3 text-sm font-semibold text-foreground">Shared</th>
                </tr>
              </thead>
              <tbody>
                {filteredRecords.map((record) => (
                  <tr key={record.id} className="border-b border-border hover:bg-surface-secondary">
                    <td className="p-3 text-foreground font-medium">{record.year}</td>
                    <td className="p-3 text-foreground">{record.apiaries?.name || '-'}</td>
                    <td className="p-3 text-foreground">
                      <Button type="button" className="justify-start !border-0 !bg-transparent !p-0 font-normal hover:!bg-transparent hover:text-green-700 dark:hover:text-green-400 hover:underline text-left" onClick={() => { setVegModalName(record.dropdown_values?.value || ''); setVegModalTypeId(record.vegetation_type_id); setVegModalOpen(true) }}>{record.dropdown_values?.value || '-'}</Button>
                    </td>
                    <td className="p-3 text-text-secondary">{new Date(record.start_date).toLocaleDateString()}</td>
                    <td className="p-3 text-text-secondary">
                      {record.end_date ? new Date(record.end_date).toLocaleDateString() : '-'}
                    </td>
                    <td className="p-3 text-right">
                      {record.gdd_value !== null ? (
                        <span className="font-semibold text-forest-700 dark:text-forest-400">{record.gdd_value}</span>
                      ) : (
                        <span className="text-text-tertiary">-</span>
                      )}
                    </td>
                    <td className="p-3 text-center">
                      <span
                        className={`inline-flex p-1.5 rounded-full ${
                          record.is_shared
                            ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400'
                            : 'bg-surface-secondary text-text-tertiary'
                        }`}
                        title={record.is_shared ? 'Shared with nearby beekeepers' : 'Not shared'}
                      >
                        <Share2 size={14} />
                      </span>
                    </td>
                  </tr>
                ))}
                {/* Community Records */}
                {filteredCommunityRecords.map((record) => (
                  <tr key={`community-${record.id}`} className="border-b border-border bg-amber-50/50 dark:bg-amber-900/10 hover:bg-amber-100/50 dark:hover:bg-amber-900/20">
                    <td className="p-3 text-foreground font-medium">{record.year}</td>
                    <td className="p-3 text-amber-700 dark:text-amber-400 text-sm">
                      <span className="flex items-center gap-1">
                        <Users size={12} />
                        {record.city || 'Nearby'}
                      </span>
                    </td>
                    <td className="p-3 text-foreground">
                      <Button type="button" className="justify-start !border-0 !bg-transparent !p-0 font-normal hover:!bg-transparent hover:text-green-700 dark:hover:text-green-400 hover:underline text-left" onClick={() => { setVegModalName(record.vegetation_name || ''); setVegModalTypeId(record.vegetation_type_id); setVegModalOpen(true) }}>{record.vegetation_name || '-'}</Button>
                    </td>
                    <td className="p-3 text-text-secondary">{new Date(record.start_date).toLocaleDateString()}</td>
                    <td className="p-3 text-text-secondary">
                      {record.end_date ? new Date(record.end_date).toLocaleDateString() : '-'}
                    </td>
                    <td className="p-3 text-right">
                      {record.gdd_value !== null ? (
                        <span className="font-semibold text-forest-700 dark:text-forest-400">{record.gdd_value}</span>
                      ) : (
                        <span className="text-text-tertiary">-</span>
                      )}
                    </td>
                    <td className="p-3 text-center">
                      <span
                        className="inline-flex p-1.5 rounded-full bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400"
                        title="Shared by nearby beekeeper"
                      >
                        <Users size={14} />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card View */}
          <div className="md:hidden divide-y divide-border">
            {filteredRecords.map((record) => (
              <div key={record.id} className="p-4 space-y-2">
                <div className="flex items-center justify-between">
                  <Button type="button" className="justify-start !border-0 !bg-transparent !p-0 text-left font-semibold text-foreground hover:!bg-transparent hover:text-green-700 dark:hover:text-green-400 hover:underline" onClick={() => { setVegModalName(record.dropdown_values?.value || ''); setVegModalTypeId(record.vegetation_type_id); setVegModalOpen(true) }}>{record.dropdown_values?.value || 'Unknown'}</Button>
                  <span className="text-sm text-text-secondary">{record.year}</span>
                </div>
                <div className="text-sm text-text-secondary">{record.apiaries?.name || '-'}</div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-text-tertiary">
                    {new Date(record.start_date).toLocaleDateString()}
                    {record.end_date && ` - ${new Date(record.end_date).toLocaleDateString()}`}
                  </span>
                  <div className="flex items-center gap-2">
                    {record.gdd_value !== null && (
                      <span className="font-semibold text-forest-700 dark:text-forest-400">{record.gdd_value} GDD</span>
                    )}
                    {record.is_shared && (
                      <Share2 size={14} className="text-green-600" />
                    )}
                  </div>
                </div>
              </div>
            ))}
            {/* Community Records */}
            {filteredCommunityRecords.map((record) => (
              <div key={`community-${record.id}`} className="p-4 space-y-2 bg-amber-50/50 dark:bg-amber-900/10">
                <div className="flex items-center justify-between">
                  <Button type="button" className="justify-start !border-0 !bg-transparent !p-0 text-left font-semibold text-foreground hover:!bg-transparent hover:text-green-700 dark:hover:text-green-400 hover:underline" onClick={() => { setVegModalName(record.vegetation_name || ''); setVegModalTypeId(record.vegetation_type_id); setVegModalOpen(true) }}>{record.vegetation_name || 'Unknown'}</Button>
                  <span className="text-sm text-text-secondary">{record.year}</span>
                </div>
                <div className="text-sm text-amber-700 dark:text-amber-400 flex items-center gap-1">
                  <Users size={12} />
                  {record.city || 'Nearby beekeeper'}
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-text-tertiary">
                    {new Date(record.start_date).toLocaleDateString()}
                    {record.end_date && ` - ${new Date(record.end_date).toLocaleDateString()}`}
                  </span>
                  <div className="flex items-center gap-2">
                    {record.gdd_value !== null && (
                      <span className="font-semibold text-forest-700 dark:text-forest-400">{record.gdd_value} GDD</span>
                    )}
                    <Users size={14} className="text-amber-600" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Empty State - but show community data if available */}
      {records.length === 0 && (
        <>
          {/* Show community data table when user has no records but community data is enabled */}
          {showCommunityData && filteredCommunityRecords.length > 0 ? (
            <div className="bg-surface dark:bg-surface rounded-lg border border-border overflow-hidden">
              <div className="p-3 bg-amber-50 dark:bg-amber-900/20 border-b border-border">
                <p className="text-sm text-amber-800 dark:text-amber-200 flex items-center gap-2">
                  <Users size={16} />
                  Showing {filteredCommunityRecords.length} shared records from nearby beekeepers
                </p>
              </div>
              {/* Desktop Table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-surface-secondary border-b border-border">
                      <th className="text-left p-3 text-sm font-semibold text-foreground">Year</th>
                      <th className="text-left p-3 text-sm font-semibold text-foreground">Location</th>
                      <th className="text-left p-3 text-sm font-semibold text-foreground">Vegetation</th>
                      <th className="text-left p-3 text-sm font-semibold text-foreground">Bloom Date</th>
                      <th className="text-right p-3 text-sm font-semibold text-foreground">GDD</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCommunityRecords.map((record) => (
                      <tr key={record.id} className="border-b border-border bg-amber-50/50 dark:bg-amber-900/10">
                        <td className="p-3 text-foreground font-medium">{record.year}</td>
                        <td className="p-3 text-amber-700 dark:text-amber-400 text-sm">
                          <span className="flex items-center gap-1">
                            <Users size={12} />
                            {record.city || 'Nearby'}
                          </span>
                        </td>
                        <td className="p-3 text-foreground">
                          <Button type="button" className="justify-start !border-0 !bg-transparent !p-0 font-normal hover:!bg-transparent hover:text-green-700 dark:hover:text-green-400 hover:underline text-left" onClick={() => { setVegModalName(record.vegetation_name || ''); setVegModalTypeId(record.vegetation_type_id); setVegModalOpen(true) }}>{record.vegetation_name || '-'}</Button>
                        </td>
                        <td className="p-3 text-text-secondary">{new Date(record.start_date).toLocaleDateString()}</td>
                        <td className="p-3 text-right">
                          {record.gdd_value !== null ? (
                            <span className="font-semibold text-forest-700 dark:text-forest-400">{record.gdd_value}</span>
                          ) : (
                            <span className="text-text-tertiary">-</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Mobile Card View */}
              <div className="md:hidden divide-y divide-border">
                {filteredCommunityRecords.map((record) => (
                  <div key={record.id} className="p-4 space-y-2 bg-amber-50/50 dark:bg-amber-900/10">
                    <div className="flex items-center justify-between">
                      <Button type="button" className="justify-start !border-0 !bg-transparent !p-0 text-left font-semibold text-foreground hover:!bg-transparent hover:text-green-700 dark:hover:text-green-400 hover:underline" onClick={() => { setVegModalName(record.vegetation_name || ''); setVegModalTypeId(record.vegetation_type_id); setVegModalOpen(true) }}>{record.vegetation_name || 'Unknown'}</Button>
                      <span className="text-sm text-text-secondary">{record.year}</span>
                    </div>
                    <div className="text-sm text-amber-700 dark:text-amber-400 flex items-center gap-1">
                      <Users size={12} />
                      {record.city || 'Nearby beekeeper'}
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <span className="text-text-tertiary">{new Date(record.start_date).toLocaleDateString()}</span>
                      {record.gdd_value !== null && (
                        <span className="font-semibold text-forest-700 dark:text-forest-400">{record.gdd_value} GDD</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="text-center py-12 bg-surface dark:bg-surface rounded-lg border border-border">
              <Thermometer size={48} className="mx-auto mb-3 text-text-tertiary opacity-50" />
              <p className="text-text-secondary mb-4">No GDD records yet.</p>
              <Link
                href="/dashboard/tools?section=gdd"
                className="inline-flex min-h-12 items-center gap-2 px-4 py-2 bg-forest-600 text-white rounded-lg hover:bg-forest-700 transition-colors"
              >
                <ExternalLink size={16} />
                Add Your First Record
              </Link>
              {apiaryCoordsList.length > 0 && !showCommunityData && (
                <p className="mt-4 text-sm text-text-tertiary">
                  Click &quot;Nearby Data&quot; to see bloom records shared by beekeepers near you.
                </p>
              )}
            </div>
          )}
        </>
      )}

      {/* No Results After Filter */}
      {records.length > 0 && filteredRecords.length === 0 && (
        <div className="text-center py-12 bg-surface dark:bg-surface rounded-lg border border-border">
          <Filter size={48} className="mx-auto mb-3 text-text-tertiary opacity-50" />
          <p className="text-text-secondary">No records match your filters.</p>
        </div>
      )}

      {/* Legend */}
      <div className="text-sm text-text-tertiary">
        <p>GDD = Σ max(0, (T<sub>max</sub> + T<sub>min</sub>) / 2) × multiplier. Seasonal multipliers: Jan ×0.5, Feb ×0.75, Mar-Dec ×1.0.</p>
      </div>

      {/* Vegetation Info Modal */}
      <VegetationInfoModal
        isOpen={vegModalOpen}
        onClose={() => setVegModalOpen(false)}
        vegetationName={vegModalName}
        vegetationTypeId={vegModalTypeId}
      />
    </div>
  )
}

