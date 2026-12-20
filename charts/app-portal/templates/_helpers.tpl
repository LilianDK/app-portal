{{- define "app-portal.fullname" -}}
{{- if contains .Chart.Name .Release.Name -}}
{{- .Release.Name | trunc 63 | trimSuffix "-" -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name .Chart.Name | trunc 63 | trimSuffix "-" -}}
{{- end -}}
{{- end -}}

{{- define "app-portal.selectorLabels" -}}
app.kubernetes.io/name: {{ .Chart.Name }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end -}}

{{- define "app-portal.labels" -}}
{{ include "app-portal.selectorLabels" . }}
app.kubernetes.io/version: {{ .Values.image.tag | quote }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version }}
{{- end -}}

{{/* Inhalt von apps.json, wie ihn das Frontend erwartet */}}
{{- define "app-portal.appsJson" -}}
{{- $cfg := dict
      "title" .Values.portal.title
      "heading" .Values.portal.heading
      "subtitle" .Values.portal.subtitle
      "version" (toString .Values.image.tag)
      "areas" .Values.portal.areas
      "apps" .Values.apps -}}
{{- toPrettyJson $cfg -}}
{{- end -}}
