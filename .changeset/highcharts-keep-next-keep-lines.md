---
'@json-to-office/core-docx': patch
'@json-to-office/shared-docx': patch
---

Honor `keepNext` and `keepLines` on a `highcharts` component. The chart is placed as an image in a paragraph of its own, and the two flags never reached that paragraph, so a chart could not be kept on the page of the paragraph after it the way an `image`, a `chart` or a `visual` can. Both are now declared in the component's schema and written on the chart's paragraph.
