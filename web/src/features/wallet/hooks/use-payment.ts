/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import i18next from 'i18next'
import { useState, useCallback, useRef } from 'react'
import { toast } from 'sonner'

import { handleServerError } from '@/lib/handle-server-error'
import { createServerError } from '@/lib/server-error-message'

import {
  calculateAmount,
  calculateStripeAmount,
  calculateWaffoAmount,
  calculateWaffoPancakeAmount,
  requestPayment,
  requestStripePayment,
  requestXunhuPayment,
  requestHaozPayPayment,
  isApiSuccess,
} from '../api'
import {
  isStripePayment,
  isWaffoPayment,
  isWaffoPancakePayment,
  isXunhuPayment,
  isHaozPayPayment,
  submitPaymentForm,
} from '../lib'
import type {
  AmountRequest,
  AmountResponse,
  PaymentResponse,
  StripePaymentResponse,
  XunhuPaymentResponse,
  HaozPayPaymentResponse,
} from '../types'

// ============================================================================
// Payment Hook
// ============================================================================

type AmountCalculator = (request: AmountRequest) => Promise<AmountResponse>

export interface PaymentAmountCalculators {
  regular: AmountCalculator
  stripe: AmountCalculator
  waffo: AmountCalculator
  waffoPancake: AmountCalculator
}

export interface XunhuQrData {
  url_qrcode: string
  url?: string
  trade_no?: string
}

const defaultPaymentAmountCalculators: PaymentAmountCalculators = {
  regular: calculateAmount,
  stripe: calculateStripeAmount,
  waffo: calculateWaffoAmount,
  waffoPancake: calculateWaffoPancakeAmount,
}

export async function requestPaymentAmount(
  topupAmount: number,
  paymentType: string,
  calculators: PaymentAmountCalculators = defaultPaymentAmountCalculators
): Promise<number> {
  let calculator = calculators.regular
  if (isStripePayment(paymentType)) {
    calculator = calculators.stripe
  } else if (isWaffoPayment(paymentType)) {
    calculator = calculators.waffo
  } else if (isWaffoPancakePayment(paymentType)) {
    calculator = calculators.waffoPancake
  }

  const response = await calculator({ amount: topupAmount })
  const amount = Number(response.data)
  if (!isApiSuccess(response) || !Number.isFinite(amount) || amount <= 0) {
    throw createServerError(response, i18next.t('Payment request failed'))
  }
  return amount
}

export function usePayment() {
  const [amount, setAmount] = useState<number>(0)
  const [calculating, setCalculating] = useState(false)
  const [processing, setProcessing] = useState(false)
  const [xunhuQrData, setXunhuQrData] = useState<XunhuQrData | null>(null)

  // Typing a new quantity or choosing another method supersedes an in-flight quote.
  const latestQuote = useRef(0)
  const calculatePaymentAmount = useCallback(
    async (
      topupAmount: number,
      paymentType: string | undefined,
      confirm = false
    ) => {
      const id = ++latestQuote.current
      if (!paymentType || topupAmount <= 0) {
        setAmount(0)
        setCalculating(false)
        return 0
      }
      setCalculating(true)
      try {
        const quote = await requestPaymentAmount(topupAmount, paymentType)
        if (id !== latestQuote.current) return 0
        setAmount(quote)
        return quote
      } catch (error) {
        if (id === latestQuote.current) {
          setAmount(0)
          if (confirm) {
            handleServerError(error, i18next.t('Payment request failed'))
          }
        }
        return 0
      } finally {
        if (id === latestQuote.current) setCalculating(false)
      }
    },
    []
  )

  // Process payment
  const processPayment = useCallback(
    async (topupAmount: number, paymentType: string) => {
      try {
        setProcessing(true)

        const isStripe = isStripePayment(paymentType)
        const isXunhu = isXunhuPayment(paymentType)
        const isHaozPay = isHaozPayPayment(paymentType)
        const amount = Math.floor(topupAmount)

        let response:
          | PaymentResponse
          | StripePaymentResponse
          | XunhuPaymentResponse
          | HaozPayPaymentResponse
        if (isStripe) {
          response = await requestStripePayment({
            amount,
            payment_method: 'stripe',
          })
        } else if (isXunhu) {
          response = await requestXunhuPayment({
            amount,
            payment_method: paymentType,
          })
        } else if (isHaozPay) {
          response = await requestHaozPayPayment({
            amount,
            payment_method: paymentType,
          })
        } else {
          response = await requestPayment({
            amount,
            payment_method: paymentType,
          })
        }

        if (!isApiSuccess(response)) {
          handleServerError(response, i18next.t('Payment request failed'))
          return false
        }

        // Handle Stripe payment
        if (isStripe) {
          const stripeData = response.data as { pay_link?: string } | undefined
          if (stripeData?.pay_link) {
            window.open(stripeData.pay_link, '_blank')
            toast.success(i18next.t('Redirecting to payment page...'))
            return true
          }
        }

        if (isHaozPay) {
          const haozPayData = response.data as { pay_link?: string } | undefined
          if (haozPayData?.pay_link) {
            const opened = window.open(haozPayData.pay_link, '_blank')
            if (!opened) {
              window.location.href = haozPayData.pay_link
            }
            toast.success(i18next.t('Redirecting to payment page...'))
            return true
          }
        }

        if (isXunhu && response.data) {
          const xunhuData = response.data as {
            url_qrcode?: string
            url?: string
            trade_no?: string
          }
          if (xunhuData.url_qrcode) {
            setXunhuQrData({
              url_qrcode: xunhuData.url_qrcode,
              url: xunhuData.url,
              trade_no: xunhuData.trade_no,
            })
            toast.success(
              i18next.t('Please scan the QR code to complete payment')
            )
            return true
          }
        }

        // Handle non-Stripe, non-Xunhu, non-HaozPay payment
        if (!isStripe && !isXunhu && !isHaozPay && response.data) {
          const url = (response as unknown as { url?: string }).url
          if (url) {
            submitPaymentForm(url, response.data)
            toast.success(i18next.t('Redirecting to payment page...'))
            return true
          }
        }

        return false
      } catch (error) {
        handleServerError(error, i18next.t('Payment request failed'))
        return false
      } finally {
        setProcessing(false)
      }
    },
    []
  )

  return {
    amount,
    calculating,
    processing,
    calculatePaymentAmount,
    processPayment,
    setAmount,
    xunhuQrData,
    setXunhuQrData,
  }
}
